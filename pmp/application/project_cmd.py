"""事务型写用例服务（落实自动规模划档、涉密卡点、变更自动分级、可配置管理字段校验与 90 天分包借款）。"""

from __future__ import annotations

from base64 import b64decode
from binascii import Error as Base64Error
from pathlib import Path
from uuid import uuid4


from collections import defaultdict
from dataclasses import replace
from datetime import date
from typing import Any, Dict, List, Optional, TYPE_CHECKING

from pmp.application.analytics_query import AnalyticsQuery

if TYPE_CHECKING:
    from pmp.application.data_governance import DataGovernanceCoordinator
from pmp.domain.config import DEFAULT_MARGIN_BY_BUSINESS_TYPE, DEFAULT_TARGET_MARGIN_RATE, LEDGER_CATEGORIES_BY_TYPE, RISK_MEASURE_STATUSES, normalize_cost_category
from pmp.domain.config import ACCOUNTING_STATUSES, CLUE_REVIEW_STATUSES, CONTRACT_TYPES, ENTITY_LINK_KINDS, EVIDENCE_STATUSES, INVOICE_FLOW_STATUSES, RECONCILIATION_STATUSES
from pmp.domain.ontology import evidence_definition, load_ontology
from pmp.domain.payment_nodes import find_payment_node, payment_node_key
from pmp.domain.models import (
    BaselinePlan,
    ChangeAndRiskRecord,
    Contract,
    CostAndCashLedger,
    EntityLink,
    EvidenceItem,
    ExtractedClue,
    FieldDefinition,
    InvoiceTracking,
    Project,
    TimesheetEntry,
)
from pmp.domain.rules import (
    RuleViolationError,
    calculate_timesheet_allocation,
    classify_baseline_change,
    effective_ledgers_for_type,
    filter_ledgers_as_of,
    merge_milestone_progress,
    resize_cost_items,
    determine_scale_level,
    validate_not_sealed,
    validate_project_initiated,
    evaluate_closeout_readiness,
    validate_closeout_conditions,
    validate_status_transition,
)
from pmp.infra.database import Database, now_iso
from pmp.infra.repos import (
    BaselineRepo,
    ChangeRiskRepo,
    ClueRepo,
    ContractRepo,
    EntityLinkRepo,
    EvidenceRepo,
    FieldDefRepo,
    InvoiceTrackingRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    TimesheetRepo,
)
from pmp.infra.repos.process_repo import sync_project_contract_amount
from pmp.infra.repos.settlement_repo import ProcessSettlementRepo


_EVIDENCE_MEDIA = {
    ".pdf": ("application/pdf", b"%PDF-"),
    ".png": ("image/png", bytes.fromhex("89504e470d0a1a0a")),
    ".jpg": ("image/jpeg", bytes.fromhex("ffd8ff")),
    ".jpeg": ("image/jpeg", bytes.fromhex("ffd8ff")),
    ".webp": ("image/webp", b"RIFF"),
    ".gif": ("image/gif", b"GIF8"),
}


class ProjectCommands:
    """写用例服务：串联 1:1 制度硬规则、跨表原子事务与审计留痕。"""

    def __init__(
        self,
        db: Database,
        queries: AnalyticsQuery,
        governance: Optional["DataGovernanceCoordinator"] = None,
    ) -> None:
        self.db = db
        self.queries = queries
        self.governance = governance

    def _record_in_tx(
        self,
        conn: Any,
        *,
        project_id: Optional[int] = None,
        project_ids: Optional[List[int]] = None,
        reason: str = "",
    ) -> None:
        if self.governance is not None:
            self.governance.record_in_tx(conn, project_id=project_id, project_ids=project_ids, reason=reason)
        else:
            self.db.bump_data_revision(reason=reason, conn=conn, project_id=project_id, project_ids=project_ids)

    def _after_tx_commit(
        self,
        *,
        project_id: Optional[int] = None,
        project_ids: Optional[List[int]] = None,
        reason: str = "",
        reconcile_cases: bool = True,
        sync_graph: bool = True,
    ) -> None:
        if self.governance is not None:
            self.governance.after_commit(
                project_id=project_id,
                project_ids=project_ids,
                reason=reason,
                reconcile_cases=reconcile_cases,
                sync_graph=sync_graph,
            )

    # ---- 可配置管理字段维护 ----

    def create_field_definition(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        key = str(payload.get("field_key") or "").strip()
        label = str(payload.get("label") or "").strip()
        if not key or not label:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "字段标识与字段名称不能为空。")
        with self.db.transaction() as conn:
            created = FieldDefRepo.create(
                conn,
                FieldDefinition(
                    id=None,
                    field_key=key,
                    label=label,
                    field_type=str(payload.get("field_type") or "text"),
                    options=list(payload.get("options") or []),
                    applicable_business_types=list(payload.get("applicable_business_types") or []),
                    applicable_scale_levels=list(payload.get("applicable_scale_levels") or []),
                    required_stage=str(payload.get("required_stage") or "选填"),
                    show_in_list=bool(payload.get("show_in_list", False)),
                    sort_order=int(payload.get("sort_order") or 100),
                    is_active=True,
                ),
            )
            self._record_in_tx(conn, reason="新增自定义管理字段")
        self._after_tx_commit(reason="新增自定义管理字段", reconcile_cases=False, sync_graph=False)
        return created.to_dict()

    def update_field_definition(self, field_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            updated = FieldDefRepo.update(conn, field_id, payload)
            self._record_in_tx(conn, reason="更新自定义管理字段")
        self._after_tx_commit(reason="更新自定义管理字段", reconcile_cases=False, sync_graph=False)
        return updated.to_dict()

    def delete_field_definition(self, field_id: int) -> None:
        with self.db.transaction() as conn:
            FieldDefRepo.delete(conn, field_id)
            self._record_in_tx(conn, reason="删除自定义管理字段")
        self._after_tx_commit(reason="删除自定义管理字段", reconcile_cases=False, sync_graph=False)

    # ---- 两阶段项目建档与立项 ----

    def create_project(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        operator = str(payload.get("operator") or payload.get("project_manager") or "项目经理").strip()
        name = str(payload.get("name") or "").strip()
        if not name:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "项目名称不能为空。")

        desired_status = str(payload.get("status") or "商机筹备")
        project_code = str(payload.get("project_code") or "").strip()
        business_type = str(payload.get("business_type") or "系统集成类项目")
        contract_amount = float(payload.get("contract_amount") or 0.0)
        # 第三条(三)：按合同金额自动计算规模分级
        auto_scale = determine_scale_level(contract_amount)
        default_margin = DEFAULT_MARGIN_BY_BUSINESS_TYPE.get(business_type, DEFAULT_TARGET_MARGIN_RATE)
        target_margin = float(payload.get("target_margin_rate") or default_margin)
        is_confidential = bool(payload.get("is_confidential", False))
        confidential_approved = bool(payload.get("confidential_approved", False))
        baseline_data = payload.get("baseline")

        if desired_status == "已立项执行":
            if not project_code:
                raise RuleViolationError("RULE_1_NO_PROJECT_CODE", "依据第8条：直接正式立项必须填写正式项目编号。")
            if not baseline_data:
                raise RuleViolationError("RULE_1_NO_BASELINE", "依据第9条：直接正式立项必须同时录入首版目标成本与里程碑/回款基线。")
            if is_confidential and not confidential_approved:
                raise RuleViolationError("RULE_CONFIDENTIAL_GATE", "依据第8/61条：涉密项目正式立项前必须完成保密办定密审核。")

        proj = Project(
            id=None,
            project_code=project_code,
            opportunity_code=str(payload.get("opportunity_code") or ""),
            contract_no=str(payload.get("contract_no") or ""),
            initiation_basis=str(payload.get("initiation_basis") or ""),
            name=name,
            customer_name=str(payload.get("customer_name") or ""),
            source=str(payload.get("source") or "集团外项目"),
            decision_type=str(payload.get("decision_type") or "非战略性项目"),
            scale_level=auto_scale,
            business_type=business_type,
            contract_amount=contract_amount,
            contract_amount_excl_tax=float(payload.get("contract_amount_excl_tax") or 0),
            bid_budget=float(payload.get("bid_budget") or 0),
            contract_signed_date=str(payload.get("contract_signed_date") or ""),
            formal_initiation_date=str(payload.get("formal_initiation_date") or ""),
            target_margin_rate=target_margin,
            project_manager=str(payload.get("project_manager") or "未指定"),
            sales_owner=str(payload.get("sales_owner") or ""),
            tech_owner=str(payload.get("tech_owner") or ""),
            branch=str(payload.get("branch") or "华东分公司"),
            start_date=str(payload.get("start_date") or ""),
            end_date=str(payload.get("end_date") or ""),
            is_confidential=is_confidential,
            confidential_approved=confidential_approved,
            low_margin_approved=bool(payload.get("low_margin_approved", False)),
            satisfaction_score=payload.get("satisfaction_score"),
            custom_fields=dict(payload.get("custom_fields") or {}),
            program_group=str(payload.get("program_group") or "").strip(),
            status=desired_status,
        )

        with self.db.transaction() as conn:
            created = ProjectRepo.create(conn, proj, operator=operator, reason=str(payload.get("reason") or "新建项目主档"))
            pid = int(created.id)  # type: ignore[arg-type]
            if baseline_data:
                self._insert_baseline(conn, pid, baseline_data, operator)
            self._record_in_tx(conn, project_id=pid, reason="新建项目主档")
        self._after_tx_commit(project_id=pid, reason="新建项目主档")
        return self.queries.get_project_detail(pid)

    def update_project_profile(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """更新项目主档基础字段、自定义管理字段、涉密定密审核与客户满意度评分。"""
        with self.db.transaction() as conn:
            existing = ProjectRepo.get(conn, project_id)
            if not existing:
                raise KeyError(f"项目 ID {project_id} 不存在")
            operator = str(payload.get("operator") or existing.project_manager or "项目经理")
            updates = dict(payload)
            if "status" in updates and updates["status"] and updates["status"] != existing.status:
                raise RuleViolationError("RULE_STATE_TRANSITION", "请通过项目状态流转接口变更项目阶段/关闭状态，禁止绕过校验直接修改状态。")
            if "contract_amount" in updates and updates["contract_amount"] is not None:
                amt = float(updates["contract_amount"])
                updates["scale_level"] = determine_scale_level(amt)
            ProjectRepo.update(conn, project_id, updates, operator=operator, reason=str(payload.get("reason") or "更新项目主档与管理字段"))
            if "contract_amount" in updates and updates["contract_amount"] is not None:
                amt = round(float(updates["contract_amount"]), 2)
                active_contracts = [
                    c for c in ContractRepo.list_by_project(conn, project_id)
                    if c.contract_type in ("主合同", "补充协议") and c.status != "已终止"
                ]
                main_contracts = [c for c in active_contracts if c.contract_type == "主合同"]
                supplements = [c for c in active_contracts if c.contract_type == "补充协议"]
                if len(main_contracts) == 1 and not supplements and abs(float(main_contracts[0].amount or 0.0) - amt) > 0.005:
                    ContractRepo.upsert(
                        conn,
                        replace(main_contracts[0], amount=amt),
                        operator=operator,
                    )
            self._record_in_tx(conn, project_id=project_id, reason="更新项目主档")
        self._after_tx_commit(project_id=project_id, reason="更新项目主档")
        return self.queries.get_project_detail(project_id)

    def delete_opportunity_project(self, project_id: int, operator: str, reason: str = "删除误建商机项目") -> Dict[str, Any]:
        """仅允许物理删除尚未发生任何台账、工时或变更记录的「商机筹备」项目；已立项项目须走「已终止」流程。"""
        with self.db.transaction() as conn:
            existing = ProjectRepo.get(conn, project_id)
            if not existing:
                raise KeyError(f"项目 ID {project_id} 不存在")
            if existing.status != "商机筹备":
                raise RuleViolationError(
                    "RULE_DELETE_ONLY_OPPORTUNITY",
                    f"项目当前状态为「{existing.status}」，依据审计留痕要求不允许物理删除，请使用「终止项目」功能。",
                )
            if LedgerRepo.list_by_project(conn, project_id):
                raise RuleViolationError("RULE_DELETE_HAS_LEDGERS", "该项目已有收支或成本台账记录，禁止删除。")
            if TimesheetRepo.list(conn, project_id=project_id):
                raise RuleViolationError("RULE_DELETE_HAS_TIMESHEETS", "该项目已有工时记录，禁止删除。")
            if ChangeRiskRepo.list_by_project(conn, project_id):
                raise RuleViolationError("RULE_DELETE_HAS_CHANGES", "该项目已有变更或风险记录，禁止删除。")
            ProjectRepo.delete(conn, project_id, operator=operator or "管理员", reason=reason or "删除误建商机项目")
            self._record_in_tx(conn, project_id=project_id, reason="删除商机项目")
        self._after_tx_commit(project_id=project_id, reason="删除商机项目")
        return {"deleted": True, "id": project_id}

    def transition_status(
        self,
        project_id: int,
        target_status: str,
        operator: str,
        reason: str = "",
        project_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            baseline = BaselineRepo.get_current(conn, project_id)
            settlement = SettlementRepo.get(conn, project_id)
            ledgers = LedgerRepo.list_by_project(conn, project_id)
            scoped, _ = filter_ledgers_as_of(ledgers, date.today())
            receipt_rows = effective_ledgers_for_type(scoped, "回款到账")[0]
            received = round(sum(row.amount for row in receipt_rows), 2)
            unreconciled = round(
                sum(row.amount for row in receipt_rows if (row.reconciliation_status or "").strip() == "业务已到账待核销"),
                2,
            )
            contracts = ContractRepo.list_by_project(conn, project_id)
            evidences = EvidenceRepo.list_by_project(conn, project_id)

            validate_status_transition(
                project=project,
                target_status=target_status,
                project_code=project_code,
                has_baseline=baseline is not None,
                settlement=settlement,
                actual_received=received,
                contracts=contracts,
                unreconciled_received=unreconciled,
                evidences=evidences,
            )

            updates: Dict[str, Any] = {"status": target_status}
            if project.status == "商机筹备" and target_status == "已立项执行":
                updates["formal_initiation_date"] = date.today().isoformat()
            if project_code is not None and project_code.strip():
                updates["project_code"] = project_code.strip()

            ProjectRepo.update(
                conn, project_id, updates,
                operator=operator or "管理员",
                reason=reason or f"状态跃迁至 {target_status}",
                action=f"TRANSITION_TO_{target_status}",
            )
            if target_status == "已关闭":
                open_cases = [
                    dict(r) for r in conn.execute(
                        "SELECT id, case_no, title, category, alert_level, impact_amount, risk_status, owner FROM risk_cases WHERE project_id = ? AND case_status != '已办结'",
                        (project_id,),
                    ).fetchall()
                ]
                readiness = evaluate_closeout_readiness(
                    project,
                    settlement,
                    received,
                    contracts=contracts,
                    unreconciled_received=unreconciled,
                    open_cases=open_cases,
                    evidences=evidences,
                )
                close_updates: Dict[str, Any] = {"closed_at": now_iso()}
                if not readiness["can_normal_close"] and readiness["can_abnormal_close"]:
                    close_updates.update({
                        "abnormal_close_approver": (settlement.abnormal_close_approver if settlement and settlement.abnormal_close_approver else (operator or "专项审批人")),
                        "abnormal_close_approved_at": (settlement.abnormal_close_approved_at if settlement and settlement.abnormal_close_approved_at else now_iso()),
                        "abnormal_close_uncollected": readiness["uncollected_amount"],
                        "abnormal_close_risk_snapshot": {
                            "unresolved_risk_count": readiness["unresolved_risk_count"],
                            "unresolved_risks": readiness["unresolved_risks"],
                            "uncollected_amount": readiness["uncollected_amount"],
                            "closed_by": operator or "管理员",
                        },
                    })
                SettlementRepo.upsert(
                    conn,
                    project_id,
                    close_updates,
                    operator=operator or "管理员",
                    reason="完成项目关闭封口（异常关闭保留未结风险与未收台账）" if (not readiness["can_normal_close"] and readiness["can_abnormal_close"]) else "完成项目关闭封口",
                )
            self._record_in_tx(conn, project_id=project_id, reason=f"状态流转至 {target_status}")
        self._after_tx_commit(project_id=project_id, reason=f"状态流转至 {target_status}")
        return self.queries.get_project_detail(project_id)

    @staticmethod
    def _insert_baseline(conn: Any, project_id: int, data: Dict[str, Any], operator: str) -> BaselinePlan:
        plan = BaselinePlan(
            id=None,
            project_id=project_id,
            version=0,
            is_current=True,
            labor_budget=float(data.get("labor_budget") or 0.0),
            subcontract_budget=float(data.get("subcontract_budget") or 0.0),
            procurement_budget=float(data.get("procurement_budget") or 0.0),
            travel_special_budget=float(data.get("travel_special_budget") or 0.0),
            indirect_tax_budget=float(data.get("indirect_tax_budget") or 0.0),
            total_target_cost=0.0,
            planned_duration_days=int(data.get("planned_duration_days") or 0),
            actual_elapsed_days=int(data.get("actual_elapsed_days") or 0),
            etc_cost=float(data["etc_cost"]) if data.get("etc_cost") is not None else None,
            cost_items=dict(data.get("cost_items") or {}),
            cost_plan_periods=dict(data.get("cost_plan_periods") or {}),
            milestones=list(data.get("milestones") or []),
            payment_plan=list(data.get("payment_plan") or []),
            change_reason=str(data.get("change_reason") or "目标基线制定/调整"),
            created_by=operator,
        )
        return BaselineRepo.create_version(conn, plan, operator=operator)

    def create_initial_baseline(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_not_sealed(project, "制定初始基线", SettlementRepo.get(conn, project_id))
            if BaselineRepo.get_current(conn, project_id):
                raise RuleViolationError("RULE_BASELINE_APPROVAL_REQUIRED", "调整已批准基线须履行变更审批。")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            self._insert_baseline(conn, project_id, payload, operator)
            self._record_in_tx(conn, project_id=project_id, reason="制定初始基线")
        self._after_tx_commit(project_id=project_id, reason="制定初始基线")
        return self.queries.get_project_detail(project_id)

    def update_progress(
        self,
        project_id: int,
        actual_elapsed_days: int,
        milestones: Optional[List[Dict[str, Any]]],
        operator: str,
        reason: str = "更新实际工期与剩余完工预测",
        etc_cost: Optional[float] = None,
    ) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, "更新项目进度")
            baseline = BaselineRepo.get_current(conn, project_id)
            if not baseline:
                raise RuleViolationError("RULE_1_NO_BASELINE", "项目尚无基线计划，无法更新进度。")
            if milestones is not None:
                milestones = merge_milestone_progress(baseline.milestones, milestones)
            BaselineRepo.update_progress(
                conn, int(baseline.id), int(actual_elapsed_days), etc_cost, milestones,  # type: ignore[arg-type]
                operator=operator or project.project_manager, reason=reason,
            )
            self._record_in_tx(conn, project_id=project_id, reason="更新项目进度与ETC")
        self._after_tx_commit(project_id=project_id, reason="更新项目进度与ETC")
        return self.queries.get_project_detail(project_id)

    def create_timesheets_batch(self, entries: List[Dict[str, Any]], operator: str) -> List[Dict[str, Any]]:
        if not entries:
            raise RuleViolationError("RULE_EMPTY_BATCH", "请至少填写一条工时记录。")
        created_list: List[Dict[str, Any]] = []
        with self.db.transaction() as conn:
            for row in entries:
                pid = int(row["project_id"])
                project = ProjectRepo.get(conn, pid)
                if not project:
                    raise KeyError(f"项目 ID {pid} 不存在")
                validate_project_initiated(project, "工时填报")
                validate_not_sealed(project, "工时填报", SettlementRepo.get(conn, pid), str(row.get("work_date") or ""))
                hours = float(row.get("hours") or 0.0)
                daily_rate = float(row.get("daily_rate") or 1200.0)
                allocated = calculate_timesheet_allocation(hours, daily_rate)
                ts = TimesheetEntry(
                    id=None,
                    project_id=pid,
                    employee_name=str(row.get("employee_name") or operator or "一线人员"),
                    staff_type=str(row.get("staff_type") or "自有人员"),
                    work_date=str(row.get("work_date") or date.today().isoformat()),
                    hours=hours,
                    work_content=str(row.get("work_content") or "项目交付实施"),
                    review_status="草稿",
                    daily_rate=daily_rate,
                    allocated_cost=allocated,
                )
                created_list.append(TimesheetRepo.create(conn, ts, operator=operator or ts.employee_name).to_dict())
            touched_pids = sorted({int(item["project_id"]) for item in created_list})
            self._record_in_tx(conn, project_ids=touched_pids, reason="批量填报工时")
        self._after_tx_commit(project_ids=touched_pids, reason="批量填报工时")
        return created_list

    def review_timesheets(
        self,
        entry_ids: List[int],
        review_status: str,
        reviewer: str,
        reason: str = "",
    ) -> List[Dict[str, Any]]:
        if review_status not in ("已审核", "异常", "草稿"):
            raise RuleViolationError("RULE_INVALID_STATUS", f"不支持的工时审核状态：{review_status}")
        with self.db.transaction() as conn:
            updated = [
                TimesheetRepo.update_review(conn, eid, review_status, reviewer or "项目经理", reason).to_dict()
                for eid in entry_ids
            ]
            touched_pids = sorted({int(item["project_id"]) for item in updated})
            self._record_in_tx(conn, project_ids=touched_pids, reason="审核工时")
        self._after_tx_commit(project_ids=touched_pids, reason="审核工时")
        return updated

    def update_timesheet(self, entry_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """仅允许修改尚未归集入账且处于「草稿 / 异常」状态的工时记录。"""
        with self.db.transaction() as conn:
            existing = TimesheetRepo.get(conn, entry_id)
            if not existing:
                raise KeyError(f"工时记录 ID {entry_id} 不存在")
            if existing.settled_to_ledger:
                raise RuleViolationError("RULE_TS_SETTLED_LOCKED", "该工时已归集入实际成本台账，禁止修改。")
            if existing.review_status == "已审核":
                raise RuleViolationError("RULE_TS_APPROVED_LOCKED", "已审核工时禁止直接修改，请先退回或保留审核留痕。")
            hours = float(payload["hours"]) if payload.get("hours") is not None else existing.hours
            daily_rate = float(payload["daily_rate"]) if payload.get("daily_rate") is not None else existing.daily_rate
            if hours <= 0 or hours > 24:
                raise RuleViolationError("RULE_INVALID_HOURS", "单条工时必须在 0~24 小时之间。")
            if daily_rate < 0:
                raise RuleViolationError("RULE_INVALID_RATE", "人天单价不能为负数。")
            updates: Dict[str, Any] = {
                "hours": hours,
                "daily_rate": daily_rate,
                "allocated_cost": calculate_timesheet_allocation(hours, daily_rate),
            }
            for k in ("employee_name", "staff_type", "work_date", "work_content"):
                if payload.get(k) is not None:
                    updates[k] = str(payload[k]).strip()
            operator = str(payload.get("operator") or existing.employee_name or "一线人员")
            reason = str(payload.get("reason") or "修改工时草稿")
            updated = TimesheetRepo.update(conn, entry_id, updates, operator=operator, reason=reason)
            self._record_in_tx(conn, project_id=existing.project_id, reason="修改工时草稿")
        self._after_tx_commit(project_id=existing.project_id, reason="修改工时草稿")
        return updated.to_dict()

    def delete_timesheet(self, entry_id: int, operator: str, reason: str = "删除误录工时草稿") -> Dict[str, Any]:
        """仅允许删除尚未归集入账且处于「草稿 / 异常」状态的工时记录。"""
        with self.db.transaction() as conn:
            existing = TimesheetRepo.get(conn, entry_id)
            if not existing:
                raise KeyError(f"工时记录 ID {entry_id} 不存在")
            if existing.settled_to_ledger:
                raise RuleViolationError("RULE_TS_SETTLED_LOCKED", "该工时已归集入实际成本台账，禁止删除。")
            if existing.review_status == "已审核":
                raise RuleViolationError("RULE_TS_APPROVED_LOCKED", "已审核工时禁止删除。")
            TimesheetRepo.delete(conn, entry_id, operator=operator or "一线人员", reason=reason or "删除误录工时草稿")
            self._record_in_tx(conn, project_id=existing.project_id, reason="删除工时草稿")
        self._after_tx_commit(project_id=existing.project_id, reason="删除工时草稿")
        return {"deleted": True, "id": entry_id}

    def settle_timesheets(self, project_id: int, operator: str, month_label: str = "") -> Dict[str, Any]:
        self.settle_timesheets_batch([project_id], operator, month_label)
        return self.queries.get_project_detail(project_id)

    def settle_timesheets_batch(self, project_ids: List[int], operator: str, month_label: str = "") -> Dict[str, Any]:
        """单事务批量归集多个项目的已审核工时入实际成本台账。"""
        unique_ids = list(dict.fromkeys(int(pid) for pid in project_ids)) if project_ids else []
        if not unique_ids:
            raise RuleViolationError("RULE_EMPTY_BATCH", "请选择至少一个待归集项目。")
        settled_projects: List[Dict[str, Any]] = []
        with self.db.transaction() as conn:
            for pid in unique_ids:
                project = ProjectRepo.get(conn, pid)
                if not project:
                    raise KeyError(f"项目 ID {pid} 不存在")
                validate_project_initiated(project, "月度人工成本归集")
                approved = [
                    t for t in TimesheetRepo.list(conn, project_id=pid, review_status="已审核")
                    if not t.settled_to_ledger
                ]
                if not approved:
                    continue
                groups = defaultdict(list)
                for entry in approved:
                    groups[(entry.work_date, entry.staff_type)].append(entry)
                cost_categories = {"自有人员": "自有员工成本", "劳务外包": "劳务派遣成本"}
                total_cost = 0.0
                for (work_date, staff_type), entries in sorted(groups.items()):
                    hours = round(sum(entry.hours for entry in entries), 2)
                    cost = round(sum(entry.allocated_cost for entry in entries), 2)
                    total_cost += cost
                    label = month_label or work_date[:7]
                    LedgerRepo.create(conn, CostAndCashLedger(
                        id=None, project_id=pid, entry_type="实际成本", category=cost_categories[staff_type],
                        amount=cost, occurred_date=work_date,
                        description=f"{label} {staff_type}工时分摊归集（{len(entries)}条，{hours}h，待双签提交财资部）",
                    ), operator or project.project_manager)
                TimesheetRepo.mark_settled(conn, [int(t.id) for t in approved if t.id is not None])
                settled_projects.append({"project_id": pid, "project_name": project.name, "count": len(approved), "amount": round(total_cost, 2)})
            if not settled_projects:
                raise RuleViolationError("RULE_NO_UNSETTLED_TIMESHEET", "当前没有待归集的已审核工时记录。")
            touched_pids = [int(item["project_id"]) for item in settled_projects]
            self._record_in_tx(conn, project_ids=touched_pids, reason="工时归集入账")
        self._after_tx_commit(project_ids=touched_pids, reason="工时归集入账")
        return {"settled_projects": settled_projects}

    def add_ledger_entry(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        entry_type = str(payload.get("entry_type") or "")
        if entry_type not in LEDGER_CATEGORIES_BY_TYPE:
            raise RuleViolationError("RULE_INVALID_LEDGER_TYPE", f"不支持的台账类型：{entry_type}")
        category = str(payload.get("category") or "").strip()
        allowed_cats = LEDGER_CATEGORIES_BY_TYPE[entry_type]
        if entry_type == "实际成本":
            canon, _ = normalize_cost_category(category)
            if canon not in allowed_cats:
                raise RuleViolationError("RULE_INVALID_LEDGER_CATEGORY", f"「实际成本」不支持科目「{category}」，请选择标准成本科目。")
        elif category not in allowed_cats:
            raise RuleViolationError(
                "RULE_INVALID_LEDGER_CATEGORY",
                f"台账类型「{entry_type}」不允许使用科目「{category}」（允许科目：{'、'.join(allowed_cats)}）。",
            )
        amount = float(payload.get("amount") or 0.0)
        allow_reversal = bool(payload.get("allow_reversal", False)) or (entry_type == "回款到账" and category == "退款/冲销")
        if entry_type == "回款到账" and category == "退款/冲销" and amount > 0:
            amount = -amount
        if not allow_reversal and amount <= 0:
            raise RuleViolationError("RULE_INVALID_AMOUNT", "台账金额必须大于 0。")
        if allow_reversal and amount == 0:
            raise RuleViolationError("RULE_INVALID_AMOUNT", "退款/冲销金额不能为 0。")

        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            if not payload.get("allow_uninitiated", False):
                validate_project_initiated(project, f"录入{entry_type}")
            if entry_type in ("实际成本", "现金支出", "分包借款"):
                validate_not_sealed(project, f"新增{entry_type}记录", SettlementRepo.get(conn, project_id),
                                    str(payload.get("occurred_date") or ""))
            acct_status = str(payload.get("accounting_status") or "").strip()
            if acct_status and acct_status not in ACCOUNTING_STATUSES:
                raise RuleViolationError("RULE_INVALID_ACCT_STATUS", f"不支持的入账状态：{acct_status}")
            recon_status = str(payload.get("reconciliation_status") or "").strip()
            if recon_status and recon_status not in RECONCILIATION_STATUSES:
                raise RuleViolationError("RULE_INVALID_RECON_STATUS", f"不支持的核销状态：{recon_status}")
            operator = str(payload.get("operator") or project.project_manager or "财务/项目经理")
            LedgerRepo.create(
                conn,
                CostAndCashLedger(
                    id=None,
                    project_id=project_id,
                    entry_type=entry_type,
                    category=category,
                    amount=amount,
                    occurred_date=str(payload.get("occurred_date") or date.today().isoformat()),
                    planned_due_date=str(payload.get("planned_due_date") or ""),
                    data_source_trust=payload.get("data_source_trust") or "填报数据",
                    accounting_status=acct_status,
                    contract_id=payload.get("contract_id"),
                    milestone_id=str(payload.get("milestone_id") or ""),
                    payment_milestone=str(payload.get("payment_milestone") or ""),
                    description=str(payload.get("description") or ""),
                    operator=operator,
                    service_period=str(payload.get("service_period") or "").strip(),
                    reconciliation_status=recon_status,
                    counterparty=str(payload.get("counterparty") or "").strip(),
                    voucher_no=str(payload.get("voucher_no") or "").strip(),
                ),
                operator=operator,
            )
            self._record_in_tx(conn, project_id=project_id, reason=f"新增{entry_type}台账")
        self._after_tx_commit(project_id=project_id, reason=f"新增{entry_type}台账")
        return self.queries.get_project_detail(project_id)

    def void_ledger_entry(self, ledger_id: int, operator: str, reason: str = "") -> Dict[str, Any]:
        with self.db.transaction() as conn:
            item = LedgerRepo.get(conn, ledger_id)
            if not item:
                raise KeyError(f"台账记录 ID {ledger_id} 不存在或已作废")
            project = ProjectRepo.get(conn, item.project_id)
            if not project:
                raise KeyError(f"项目 ID {item.project_id} 不存在")
            if item.entry_type in ("实际成本", "现金支出", "分包借款"):
                validate_not_sealed(project, f"作废{item.entry_type}记录", SettlementRepo.get(conn, item.project_id), item.occurred_date)
            LedgerRepo.void(conn, ledger_id, operator or project.project_manager, reason or "手工纠错作废")
            pid = item.project_id
            self._record_in_tx(conn, project_id=pid, reason="作废台账记录")
        self._after_tx_commit(project_id=pid, reason="作废台账记录")
        return self.queries.get_project_detail(pid)

    def add_change_or_risk(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        record_type = str(payload.get("record_type") or "变更申请")
        title = str(payload.get("title") or "").strip()
        approval_basis = str(payload.get("approval_basis") or "").strip() if record_type == "变更申请" else ""
        measure_status = str(payload.get("measure_status") or "推进中")
        if measure_status not in RISK_MEASURE_STATUSES:
            raise RuleViolationError("RULE_RISK_MEASURE_STATUS", "请选择有效的措施完成情况。")
        if not title:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "标题不能为空。")

        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, f"发起{record_type}")
            if record_type == "变更申请":
                validate_not_sealed(project, "新增变更申请", SettlementRepo.get(conn, project_id), str(payload.get("occurred_date") or ""))

            budget_delta = float(payload.get("impact_budget_delta") or 0.0)
            days_delta = int(payload.get("impact_days_delta") or 0)
            change_level = str(payload.get("change_level") or "")
            alert_level = str(payload.get("alert_level") or ("黄" if record_type == "风险预警" else "蓝"))

            impact_category = str(payload.get("impact_cost_category") or "").strip()
            if impact_category and impact_category not in LEDGER_CATEGORIES_BY_TYPE["实际成本"]:
                raise RuleViolationError("RULE_LEDGER_CATEGORY", "请选择标准成本科目。")
            if record_type == "变更申请":
                current = BaselineRepo.get_current(conn, project_id)
                original = BaselineRepo.get_original(conn, project_id)
                if current and original:
                    auto = classify_baseline_change(
                        project, original, current.total_target_cost + budget_delta, current.planned_duration_days + days_delta,
                    )
                    change_level, alert_level = auto["change_level"], auto["risk_alert_level"]
                else:
                    change_level = "一般变更"

            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            status = "已批准" if approval_basis else "待审批" if record_type == "变更申请" else "整改中"
            description = str(payload.get("description") or "").strip()
            if approval_basis:
                description = f"{description}\n审批依据：{approval_basis}".strip()
            record = ChangeRiskRepo.create(
                conn,
                ChangeAndRiskRecord(
                    id=None,
                    project_id=project_id,
                    record_type=record_type,
                    change_level=change_level,
                    category=impact_category or str(payload.get("category") or ("预算" if record_type == "变更申请" else "交付风险")),
                    title=title,
                    description=description,
                    impact_budget_delta=budget_delta,
                    impact_days_delta=days_delta,
                    alert_level=alert_level,
                    approval_status=status,
                    measure_status=measure_status,
                    control_result=str(payload.get("control_result") or "").strip(),
                    rectification_plan=str(payload.get("rectification_plan") or ""),
                    owner=str(payload.get("owner") or project.project_manager),
                    due_date=str(payload.get("due_date") or ""),
                    progress_pct=int(payload.get("progress_pct") or 0),
                    co_departments=list(payload.get("co_departments") or []),
                    oa_ref=str(payload.get("oa_ref") or ""),
                    finding_key=str(payload.get("finding_key") or ""),
                    occurred_date=str(payload.get("occurred_date") or ""),
                    operator=operator,
                ),
                operator=operator,
            )
            if approval_basis:
                self._apply_approved_change(conn, project, record, operator)
            self._record_in_tx(conn, project_id=project_id, reason=f"新增{record_type}")
        self._after_tx_commit(project_id=project_id, reason=f"新增{record_type}")
        return self.queries.get_project_detail(project_id)

    def handle_change_or_risk(self, record_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            rec = ChangeRiskRepo.get(conn, record_id)
            if not rec:
                raise KeyError(f"记录 ID {record_id} 不存在")
            project = ProjectRepo.get(conn, rec.project_id)
            if not project:
                raise KeyError(f"项目 ID {rec.project_id} 不存在")

            new_status = str(payload.get("approval_status") or rec.approval_status)
            operator = str(payload.get("approver") or payload.get("operator") or "审批人")
            reason = str(payload.get("reason") or f"状态/进度更新：{new_status}")

            measure_status = payload.get("measure_status", rec.measure_status)
            if measure_status not in RISK_MEASURE_STATUSES:
                raise RuleViolationError("RULE_RISK_MEASURE_STATUS", "请选择有效的措施完成情况。")
            updates = {
                "approval_status": new_status,
                "approver": operator,
                "rectification_plan": payload.get("rectification_plan", rec.rectification_plan),
                "measure_status": measure_status,
                "control_result": str(payload.get("control_result", rec.control_result)).strip(),
                "alert_level": payload.get("alert_level", rec.alert_level),
                "owner": payload.get("owner", rec.owner),
                "due_date": payload.get("due_date", rec.due_date),
                "progress_pct": 100 if new_status == "已闭环" else payload.get("progress_pct", rec.progress_pct),
            }
            if rec.record_type == "变更申请" and new_status == "已批准" and rec.approval_status != "已批准":
                updates.update(self._apply_approved_change(conn, project, rec, operator))
            ChangeRiskRepo.update(conn, record_id, updates, operator=operator, reason=reason)
            pid = rec.project_id
            self._record_in_tx(conn, project_id=pid, reason="处理变更或风险")
        self._after_tx_commit(project_id=pid, reason="处理变更或风险")
        return self.queries.get_project_detail(pid)

    @staticmethod
    def _apply_approved_change(conn, project: Project, record: ChangeAndRiskRecord, operator: str) -> dict:
        validate_not_sealed(project, "登记批准变更并刷新基线", SettlementRepo.get(conn, record.project_id), record.occurred_date)
        baselines = BaselineRepo.list_by_project(conn, record.project_id)
        if any(plan.linked_change_id == record.id for plan in baselines):
            return {}
        current = next((plan for plan in baselines if plan.is_current and plan.approval_status == "已批准"), None)
        if not (record.impact_budget_delta or record.impact_days_delta):
            return {}
        if current is None:
            raise RuleViolationError("RULE_1_NO_BASELINE", "项目尚无已批准基线，无法登记预算或工期调整。")

        target = round(current.total_target_cost + record.impact_budget_delta, 2)
        days = current.planned_duration_days + record.impact_days_delta
        if target < 0 or days < 0:
            raise RuleViolationError("RULE_BASELINE_RANGE", "调整后的目标成本与计划工期必须大于或等于零。")
        items = dict(current.cost_items)
        source_meta = dict(current.source_meta)
        if record.impact_budget_delta:
            if record.category in LEDGER_CATEGORIES_BY_TYPE["实际成本"]:
                if not items and current.total_target_cost > 0:
                    raise RuleViolationError("RULE_COST_ITEMS_REQUIRED", "请先拆分当前目标成本，再按科目调整。")
                amount = round(items.get(record.category, 0.0) + record.impact_budget_delta, 2)
                if amount < 0:
                    raise RuleViolationError("RULE_BASELINE_RANGE", "调整后的科目预算必须大于或等于零。")
                items[record.category] = amount
            else:
                items = resize_cost_items(items, target)
                if not items:
                    source_meta["cost_allocation_pending"] = True
        BaselineRepo.create_version(conn, replace(
            current, cost_items=items, total_target_cost=target, planned_duration_days=days,
            source_meta=source_meta, linked_change_id=record.id,
            change_reason=f"登记已批变更 #{record.id}「{record.title}」",
        ), operator)
        auto = classify_baseline_change(project, baselines[-1], target, days)
        return {"change_level": auto["change_level"], "alert_level": auto["risk_alert_level"]}

    def void_change_or_risk(self, record_id: int, operator: str, reason: str = "") -> Dict[str, Any]:
        with self.db.transaction() as conn:
            rec = ChangeRiskRepo.get(conn, record_id)
            if not rec:
                raise KeyError(f"记录 ID {record_id} 不存在或已作废")
            if rec.record_type == "变更申请" and rec.approval_status == "已批准":
                raise RuleViolationError("RULE_VOID_APPROVED_CHANGE", "已批准并生效的变更申请不允许作废。")
            ChangeRiskRepo.void(conn, record_id, operator or "项目经理", reason or "作废误录备忘")
            pid = rec.project_id
            self._record_in_tx(conn, project_id=pid, reason="作废变更或风险")
        self._after_tx_commit(project_id=pid, reason="作废变更或风险")
        return self.queries.get_project_detail(pid)

    def update_settlement(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, "更新验收与决算信息")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            ledgers = LedgerRepo.list_by_project(conn, project_id)

            scoped, _ = filter_ledgers_as_of(ledgers, date.today())
            updates = dict(payload)
            for key in ("pre_acceptance_date", "final_acceptance_date", "settlement_completed_date", "archive_completed_date"):
                if updates.get(key):
                    updates[key] = date.fromisoformat(str(updates[key])).isoformat()
            if updates.get("settlement_status") == "已完成" and not updates.get("settlement_completed_date"):
                existing = SettlementRepo.get(conn, project_id)
                if not existing or not existing.settlement_completed_date or "settlement_completed_date" in updates:
                    raise RuleViolationError("RULE_REQUIRED_FIELD", "决算完成须填写实际完成日。")
            contracts = ContractRepo.list_by_project(conn, project_id)
            active_sum = round(
                sum(float(c.amount or 0.0) for c in contracts if c.contract_type in ("主合同", "补充协议") and c.status != "已终止"),
                2,
            )
            eff_contract = active_sum if active_sum > 0 else round(float(project.contract_amount or 0.0), 2)
            if "final_revenue" not in updates or updates["final_revenue"] is None:
                recognized = sum(row.amount for row in effective_ledgers_for_type(scoped, "收入确认")[0])
                updates["final_revenue"] = recognized if recognized > 0 else eff_contract
            if "final_cost" not in updates or updates["final_cost"] is None:
                updates["final_cost"] = sum(row.amount for row in effective_ledgers_for_type(scoped, "实际成本")[0])
            receipt_rows = effective_ledgers_for_type(scoped, "回款到账")[0]
            received_now = round(sum(row.amount for row in receipt_rows), 2)
            uncollected_now = round(max(0.0, eff_contract - received_now), 2)
            existing_s = SettlementRepo.get(conn, project_id)
            claimed_cleared = bool(
                updates.get("receivable_cleared", existing_s.receivable_cleared if existing_s else False)
                or updates.get("finance_confirmed_cleared", getattr(existing_s, "finance_confirmed_cleared", False) if existing_s else False)
            )
            updates["reconciliation_diff_amount"] = uncollected_now if (claimed_cleared and uncollected_now > 0.01) else 0.0
            if updates.get("finance_confirmed_cleared") and not updates.get("finance_confirmed_at"):
                updates["finance_confirmed_at"] = now_iso()
            if updates.get("finance_confirmed_cleared") and not updates.get("finance_confirmed_by"):
                updates["finance_confirmed_by"] = operator
            if updates.get("abnormal_close_approved") and not updates.get("abnormal_close_approved_at"):
                updates["abnormal_close_approved_at"] = now_iso()
            if updates.get("abnormal_close_approved") and not updates.get("abnormal_close_approver"):
                updates["abnormal_close_approver"] = operator
            if updates.get("abnormal_close_approved"):
                updates["abnormal_close_uncollected"] = uncollected_now

            SettlementRepo.upsert(conn, project_id, updates, operator=operator, reason=str(updates.get("reason") or "更新验收、决算与归档信息"))
            self._record_in_tx(conn, project_id=project_id, reason="更新验收与决算")
        self._after_tx_commit(project_id=project_id, reason="更新验收与决算")
        return self.queries.get_project_detail(project_id)

    # ---- 合同、证据三态核验、关系边与 AI 线索复核闭环 ----

    def upsert_contract(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        ctype = str(payload.get("contract_type") or "主合同")
        if ctype not in CONTRACT_TYPES:
            raise RuleViolationError("RULE_INVALID_CONTRACT_TYPE", f"不支持的合同类型：{ctype}")
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            ContractRepo.upsert(
                conn,
                Contract(
                    id=payload.get("id"),
                    project_id=project_id,
                    contract_no=str(payload.get("contract_no") or ""),
                    contract_type=ctype,
                    title=str(payload.get("title") or ""),
                    counterparty=str(payload.get("counterparty") or project.customer_name),
                    amount=float(payload.get("amount") or 0.0),
                    amount_excl_tax=float(payload.get("amount_excl_tax") or 0.0),
                    signed_date=str(payload.get("signed_date") or ""),
                    effective_date=str(payload.get("effective_date") or ""),
                    status=str(payload.get("status") or "已生效"),
                    payment_terms_summary=str(payload.get("payment_terms_summary") or ""),
                    oa_ref=str(payload.get("oa_ref") or ""),
                    source_ref=str(payload.get("source_ref") or ""),
                ),
                operator=operator,
            )
            sync_project_contract_amount(conn, project_id, operator, reason="合同台账更新同步项目合同额")
            self._record_in_tx(conn, project_id=project_id, reason="维护合同/补充协议")
        self._after_tx_commit(project_id=project_id, reason="维护合同/补充协议")
        return self.queries.get_project_lifecycle(project_id)

    @property
    def evidence_dir(self) -> Path:
        return Path(self.db.db_path).resolve().parent / "evidences"

    def get_evidence_file(self, project_id: int, evidence_id: int) -> tuple[Path, str, str]:
        with self.db.read_session() as conn:
            evidence = EvidenceRepo.get(conn, evidence_id)
        if not evidence or evidence.project_id != project_id or not evidence.attachment_token:
            raise KeyError("证据原件不存在")
        path = self.evidence_dir / evidence.attachment_token
        if not path.is_file():
            raise KeyError("证据原件不存在")
        return path, evidence.attachment_name, _EVIDENCE_MEDIA[Path(evidence.attachment_name).suffix.lower()][0]

    def verify_evidence(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        status = str(payload.get("verification_status") or "缺少证据待核实")
        if status not in EVIDENCE_STATUSES:
            raise RuleViolationError("RULE_INVALID_EVIDENCE_STATUS", "证据核验状态无效。")
        stage_key = str(payload.get("stage_key") or "")
        check_key = str(payload.get("check_key") or "")
        check = evidence_definition(stage_key, check_key)
        if not check:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "请选择该步骤下的核查项。")
        oa_ref, note = (str(payload.get(key) or "").strip() for key in ("oa_ref", "note"))
        if check.get("options") and status == "已确认完成" and note not in check["options"]:
            raise RuleViolationError("RULE_INVALID_DECISION", "请选择本体活动允许的处理结果。")
        if status == "特批豁免" and not (oa_ref and note):
            raise RuleViolationError("RULE_EXCEPTION_BASIS_REQUIRED", "特批须登记外部单号与核实说明。")
        if status == "确认未完成" and not note:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "确认未完成须登记核实说明。")
        encoded = str(payload.get("attachment_base64") or "")
        attachment_path = None
        if encoded:
            name = Path(str(payload.get("attachment_name") or "").replace(chr(92), "/")).name
            suffix = Path(name).suffix.lower()
            if suffix not in _EVIDENCE_MEDIA or len(encoded) > 14_000_000:
                raise RuleViolationError("RULE_INVALID_EVIDENCE_FILE", "请提供不超过 10 MB 的 PDF 或图片。")
            try:
                content = b64decode(encoded, validate=True)
            except (ValueError, Base64Error) as exc:
                raise RuleViolationError("RULE_INVALID_EVIDENCE_FILE", "附件内容无法读取。") from exc
            if len(content) > 10 * 1024 * 1024 or not content.startswith(_EVIDENCE_MEDIA[suffix][1]):
                raise RuleViolationError("RULE_INVALID_EVIDENCE_FILE", "文件类型与内容不符或超过 10 MB。")
            if suffix == ".webp" and content[8:12] != b"WEBP":
                raise RuleViolationError("RULE_INVALID_EVIDENCE_FILE", "图片内容无法读取。")
        try:
            with self.db.transaction() as conn:
                project = ProjectRepo.get(conn, project_id)
                if not project:
                    raise KeyError(f"项目 ID {project_id} 不存在")
                prior = EvidenceRepo.get(conn, payload["id"]) if payload.get("id") else None
                if payload.get("id") and (not prior or (prior.project_id, prior.stage_key, prior.check_key)
                                          != (project_id, stage_key, check_key)):
                    raise KeyError("核查项证据不存在")
                token = prior.attachment_token if prior else ""
                attachment_name = prior.attachment_name if prior else ""
                if encoded:
                    self.evidence_dir.mkdir(parents=True, exist_ok=True)
                    token, attachment_name = uuid4().hex, name
                    attachment_path = self.evidence_dir / token
                    attachment_path.write_bytes(content)
                operator = str(payload.get("operator") or project.project_manager or "项目经理")
                EvidenceRepo.record(conn, EvidenceItem(
                    id=None, project_id=project_id, stage_key=stage_key, check_key=check_key,
                    evidence_type=check["title"], title=str(payload.get("title") or check["title"]),
                    verification_status=status,
                    evidence_date=str(payload.get("evidence_date") or (prior.evidence_date if prior else "")),
                    related_milestone=str(payload.get("related_milestone") or (prior.related_milestone if prior else "")),
                    related_contract_no=str(payload.get("related_contract_no") or (prior.related_contract_no if prior else "")),
                    file_ref=str(payload.get("file_ref") or (prior.file_ref if prior else "")),
                    oa_ref=oa_ref, note=note, attachment_token=token, attachment_name=attachment_name,
                ), operator=operator)
                self._record_in_tx(conn, project_id=project_id, reason="核验节点证据")
        except Exception:
            if attachment_path:
                attachment_path.unlink(missing_ok=True)
            raise
        self._after_tx_commit(project_id=project_id, reason="核验节点证据")
        return self.queries.get_project_detail(project_id)

    def create_entity_link(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        link_kind = str(payload.get("link_kind") or "hard_dependency")
        if link_kind not in ENTITY_LINK_KINDS:
            raise RuleViolationError("RULE_INVALID_LINK_KIND", f"不支持的关系类型：{link_kind}")
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            if payload.get("rel_type") == "maps_to":
                base = BaselineRepo.get_current(conn, project_id)
                reference = str(payload.get("dst_id") or "")
                node = find_payment_node(base.payment_plan if base else [], reference)
                sources = {
                    "ledger": LedgerRepo.list_by_project,
                    "invoice": InvoiceTrackingRepo.list_by_project,
                    "process_settlement": ProcessSettlementRepo.list_by_project,
                }
                source = sources.get(payload.get("src_type"))
                row = next((item for item in source(conn, project_id)
                            if str(item.id) == str(payload.get("src_id"))), None) if source else None
                if (payload.get("dst_type") != "payment_node" or link_kind != "hard_dependency" or
                        not node or payment_node_key(node) != reference or not row):
                    raise RuleViolationError("RULE_INVALID_LINK_KIND", "请选择同一项目内有效的台账记录和合同付款节点。")
                if getattr(row, "contract_id", None):
                    contract = ContractRepo.get(conn, row.contract_id)
                    if contract and node.get("contract_no") and contract.contract_no != node["contract_no"]:
                        raise RuleViolationError("RULE_INVALID_LINK_KIND", "付款节点与台账记录的合同不一致。")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            EntityLinkRepo.create(
                conn,
                EntityLink(
                    id=None,
                    project_id=project_id,
                    src_type=str(payload.get("src_type") or ""),
                    src_id=str(payload.get("src_id") or ""),
                    rel_type=str(payload.get("rel_type") or "impacts"),
                    dst_type=str(payload.get("dst_type") or ""),
                    dst_id=str(payload.get("dst_id") or ""),
                    link_kind=link_kind,
                    ref_clause=str(payload.get("ref_clause") or ""),
                    note=str(payload.get("note") or ""),
                ),
                operator=operator,
            )
            self._record_in_tx(conn, project_id=project_id, reason="建立实体关联")
        self._after_tx_commit(project_id=project_id, reason="建立实体关联")
        return self.queries.get_project_impact_graph(project_id)

    def create_manual_clue(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """手工登记会议承诺、合同条款或待核实线索（无大模型密钥时也可完整使用复核闭环）。"""
        title = str(payload.get("title") or "").strip()
        content = str(payload.get("content") or "").strip()
        if not title or not content:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "线索标题与说明不能为空。")
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            created = ClueRepo.create(
                conn,
                ExtractedClue(
                    id=None,
                    project_id=project_id,
                    source_doc_type=str(payload.get("source_doc_type") or "会议纪要"),
                    source_doc_name=str(payload.get("source_doc_name") or "手工登记"),
                    clue_type=str(payload.get("clue_type") or "管理承诺"),
                    title=title,
                    content=content,
                    excerpt=str(payload.get("excerpt") or "").strip()[:200],
                    suggested_stage_key=str(payload.get("suggested_stage_key") or ""),
                    suggested_owner=str(payload.get("suggested_owner") or project.project_manager),
                    suggested_due_date=str(payload.get("suggested_due_date") or ""),
                    review_status="待核实",
                ),
                operator=operator,
            )
            self._record_in_tx(conn, project_id=project_id, reason="手工登记线索")
        self._after_tx_commit(project_id=project_id, reason="手工登记线索", reconcile_cases=False, sync_graph=True)
        return created.to_dict()

    def review_clue(
        self,
        clue_id: int,
        review_status: str,
        operator: str,
        review_note: str = "",
        adopt_action: str = "record_only",
    ) -> Dict[str, Any]:
        """人工复核线索：采纳后可一键转为整改跟踪项或写入节点证据，并触发项目重算。"""
        if review_status not in CLUE_REVIEW_STATUSES:
            raise RuleViolationError("RULE_INVALID_CLUE_STATUS", f"不支持的线索复核状态：{review_status}")
        with self.db.transaction() as conn:
            updated = ClueRepo.review(conn, clue_id, review_status, operator or "项目经理", review_note)
            pid = updated.project_id
            if review_status == "已采纳":
                if adopt_action == "to_risk":
                    ChangeRiskRepo.create(
                        conn,
                        ChangeAndRiskRecord(
                            id=None,
                            project_id=pid,
                            record_type="风险预警",
                            change_level="",
                            category="回款风险" if updated.clue_type == "付款条件" else "交付风险",
                            title=f"[线索采纳] {updated.title}"[:48],
                            description=f"来源：{updated.source_doc_type}({updated.source_doc_name})\n{updated.content}",
                            alert_level="黄",
                            approval_status="整改中",
                            rectification_plan=review_note or updated.content,
                            measure_status="推进中",
                            owner=updated.suggested_owner or operator or "项目经理",
                            due_date=updated.suggested_due_date,
                            operator=operator or "项目经理",
                        ),
                        operator=operator or "项目经理",
                    )
                elif adopt_action == "to_evidence":
                    code = updated.suggested_stage_key
                    checks = [item for item in load_ontology().evidence.get(code, ()) if not item.get("options")]
                    if not checks:
                        raise RuleViolationError("RULE_REQUIRED_FIELD", "线索需要关联一个本体活动的证据核查项。")
                    EvidenceRepo.record(
                        conn,
                        EvidenceItem(
                            id=None,
                            project_id=pid,
                            stage_key=code,
                            check_key=checks[0]["key"],
                            evidence_type=updated.title[:32],
                            title=updated.title,
                            verification_status="缺少证据待核实",
                            file_ref=updated.source_doc_name,
                            note=review_note or updated.content,
                            verified_by=operator or "项目经理",
                        ),
                        operator=operator or "项目经理",
                    )
            self._record_in_tx(conn, project_id=pid, reason="复核线索")
        self._after_tx_commit(project_id=pid, reason="复核线索")
        return {
            "clue": updated.to_dict(),
            "project_detail": self.queries.get_project_detail(pid),
        }

    # ---- v3.0 发票流转追踪台账 ----

    def upsert_invoice_tracking(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        flow_status = str(payload.get("customer_flow_status") or "待确认").strip()
        if flow_status not in INVOICE_FLOW_STATUSES:
            raise RuleViolationError("RULE_INVALID_INVOICE_STATUS", f"不支持的发票流转状态：{flow_status}")
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            operator = str(payload.get("operator") or project.sales_owner or project.project_manager or "销售负责人")
            saved = InvoiceTrackingRepo.upsert(
                conn,
                InvoiceTracking(
                    id=payload.get("id"),
                    project_id=project_id,
                    invoice_no=str(payload.get("invoice_no") or "").strip(),
                    payment_milestone=str(payload.get("payment_milestone") or "").strip(),
                    invoice_date=str(payload.get("invoice_date") or date.today().isoformat()).strip(),
                    amount=float(payload.get("amount") or 0.0),
                    customer_recipient=str(payload.get("customer_recipient") or "").strip(),
                    customer_flow_status=flow_status,
                    status_updated_at=str(payload.get("status_updated_at") or "").strip(),
                    follow_up_owner=str(payload.get("follow_up_owner") or operator).strip(),
                    note=str(payload.get("note") or "").strip(),
                    source_ref=str(payload.get("source_ref") or "").strip(),
                    is_voided=bool(payload.get("is_voided", False)),
                ),
                operator=operator,
                reason=str(payload.get("reason") or "登记或更新发票流转状态"),
            )
            self._record_in_tx(conn, project_id=project_id, reason="维护发票流转台账")
        self._after_tx_commit(project_id=project_id, reason="维护发票流转台账")
        return saved.to_dict()
