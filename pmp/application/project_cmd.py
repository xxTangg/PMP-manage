"""事务型写用例服务（落实自动规模划档、涉密卡点、变更自动分级、可配置管理字段校验与 90 天分包借款）。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.config import COST_CATEGORY_MAP, DEFAULT_MARGIN_BY_BUSINESS_TYPE, DEFAULT_TARGET_MARGIN_RATE, LEDGER_CATEGORIES_BY_TYPE
from pmp.domain.models import BaselinePlan, ChangeAndRiskRecord, CostAndCashLedger, FieldDefinition, Project, TimesheetEntry
from pmp.domain.rules import (
    RuleViolationError,
    calculate_timesheet_allocation,
    classify_change_level,
    determine_scale_level,
    validate_custom_fields_for_stage,
    validate_not_sealed,
    validate_project_initiated,
    validate_status_transition,
)
from pmp.infra.database import Database, now_iso
from pmp.infra.repos import (
    BaselineRepo,
    ChangeRiskRepo,
    FieldDefRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    TimesheetRepo,
)


class ProjectCommands:
    """写用例服务：串联 1:1 制度硬规则、跨表原子事务与审计留痕。"""

    def __init__(self, db: Database, queries: AnalyticsQuery) -> None:
        self.db = db
        self.queries = queries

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
        return created.to_dict()

    def update_field_definition(self, field_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            updated = FieldDefRepo.update(conn, field_id, payload)
        return updated.to_dict()

    def delete_field_definition(self, field_id: int) -> None:
        with self.db.transaction() as conn:
            FieldDefRepo.delete(conn, field_id)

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
            initiation_basis=str(payload.get("initiation_basis") or ("生效合同" if desired_status == "已立项执行" else "")),
            name=name,
            customer_name=str(payload.get("customer_name") or ""),
            source=str(payload.get("source") or "集团外项目"),
            decision_type=str(payload.get("decision_type") or "非战略性项目"),
            scale_level=auto_scale,
            business_type=business_type,
            contract_amount=contract_amount,
            contract_amount_excl_tax=float(payload.get("contract_amount_excl_tax") or round(contract_amount / 1.06, 2)),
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
            status=desired_status,
        )

        with self.db.transaction() as conn:
            field_defs = FieldDefRepo.list_all(conn, active_only=True)
            validate_custom_fields_for_stage(proj, desired_status, field_defs)
            created = ProjectRepo.create(conn, proj, operator=operator, reason=str(payload.get("reason") or "新建项目主档"))
            pid = int(created.id)  # type: ignore[arg-type]
            if baseline_data:
                self._insert_baseline(conn, pid, baseline_data, operator)

        return self.queries.get_project_detail(pid)

    def update_project_profile(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        """更新项目主档基础字段、自定义管理字段、涉密定密审核与客户满意度评分。"""
        with self.db.transaction() as conn:
            existing = ProjectRepo.get(conn, project_id)
            if not existing:
                raise KeyError(f"项目 ID {project_id} 不存在")
            operator = str(payload.get("operator") or existing.project_manager or "项目经理")
            updates = dict(payload)
            if "contract_amount" in updates and updates["contract_amount"] is not None:
                amt = float(updates["contract_amount"])
                updates["scale_level"] = determine_scale_level(amt)
                updates["contract_amount_excl_tax"] = round(amt / 1.06, 2)
            ProjectRepo.update(conn, project_id, updates, operator=operator, reason=str(payload.get("reason") or "更新项目主档与管理字段"))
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
            received = sum(x.amount for x in ledgers if x.entry_type == "回款到账")
            field_defs = FieldDefRepo.list_all(conn, active_only=True)

            validate_status_transition(
                project=project,
                target_status=target_status,
                project_code=project_code,
                has_baseline=baseline is not None,
                settlement=settlement,
                actual_received=received,
                field_defs=field_defs,
            )

            updates: Dict[str, Any] = {"status": target_status}
            if project_code is not None and project_code.strip():
                updates["project_code"] = project_code.strip()

            ProjectRepo.update(
                conn, project_id, updates,
                operator=operator or "管理员",
                reason=reason or f"状态跃迁至 {target_status}",
                action=f"TRANSITION_TO_{target_status}",
            )
            if target_status == "已关闭":
                SettlementRepo.upsert(conn, project_id, {"closed_at": now_iso()}, operator=operator or "管理员", reason="完成项目关闭封口")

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
            milestones=list(data.get("milestones") or []),
            payment_plan=list(data.get("payment_plan") or []),
            change_reason=str(data.get("change_reason") or "目标基线制定/调整"),
            created_by=operator,
        )
        return BaselineRepo.create_version(conn, plan, operator=operator)

    def create_or_adjust_baseline(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_not_sealed(project, "调整目标基线与预算计划")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            self._insert_baseline(conn, project_id, payload, operator)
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
            BaselineRepo.update_progress(
                conn, int(baseline.id), int(actual_elapsed_days), etc_cost, milestones,  # type: ignore[arg-type]
                operator=operator or project.project_manager, reason=reason,
            )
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
                validate_not_sealed(project, "工时填报")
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
            return [
                TimesheetRepo.update_review(conn, eid, review_status, reviewer or "项目经理", reason).to_dict()
                for eid in entry_ids
            ]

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
        return {"deleted": True, "id": entry_id}

    def settle_timesheets(self, project_id: int, operator: str, month_label: str = "") -> Dict[str, Any]:
        """按附件 9 区分自有员工成本与劳务派遣成本分别归集入账（单一原子事务）。"""
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, "月度人工成本归集")
            validate_not_sealed(project, "月度人工成本归集")
            approved = [
                t for t in TimesheetRepo.list(conn, project_id=project_id, review_status="已审核")
                if not t.settled_to_ledger
            ]
            if not approved:
                raise RuleViolationError("RULE_NO_UNSETTLED_TIMESHEET", "当前没有待归集的已审核工时记录。")

            label = month_label or date.today().strftime("%Y-%m")
            for stype, ledger_cat in (("自有人员", "自有员工成本"), ("劳务外包", "劳务派遣成本")):
                group = [t for t in approved if (t.staff_type or "自有人员") == stype]
                if not group:
                    continue
                hrs = round(sum(t.hours for t in group), 2)
                cost = round(sum(t.allocated_cost for t in group), 2)
                LedgerRepo.create(
                    conn,
                    CostAndCashLedger(
                        id=None,
                        project_id=project_id,
                        entry_type="实际成本",
                        category=ledger_cat,
                        amount=cost,
                        occurred_date=date.today().isoformat(),
                        description=f"{label} 月度{stype}工时分摊归集（{len(group)}条，{hrs}h，待双签提交财资部）",
                        operator=operator or project.project_manager,
                    ),
                    operator=operator or project.project_manager,
                )
            TimesheetRepo.mark_settled(conn, [int(t.id) for t in approved if t.id is not None])
        return self.queries.get_project_detail(project_id)

    def settle_timesheets_batch(self, project_ids: List[int], operator: str, month_label: str = "") -> Dict[str, Any]:
        """单事务批量归集多个项目的已审核工时入实际成本台账。"""
        unique_ids = list(dict.fromkeys(int(pid) for pid in project_ids)) if project_ids else []
        if not unique_ids:
            raise RuleViolationError("RULE_EMPTY_BATCH", "请选择至少一个待归集项目。")
        settled_projects: List[Dict[str, Any]] = []
        with self.db.transaction() as conn:
            label = month_label or date.today().strftime("%Y-%m")
            for pid in unique_ids:
                project = ProjectRepo.get(conn, pid)
                if not project:
                    raise KeyError(f"项目 ID {pid} 不存在")
                validate_project_initiated(project, "月度人工成本归集")
                validate_not_sealed(project, "月度人工成本归集")
                approved = [
                    t for t in TimesheetRepo.list(conn, project_id=pid, review_status="已审核")
                    if not t.settled_to_ledger
                ]
                if not approved:
                    continue
                total_cost = 0.0
                for stype, ledger_cat in (("自有人员", "自有员工成本"), ("劳务外包", "劳务派遣成本")):
                    group = [t for t in approved if (t.staff_type or "自有人员") == stype]
                    if not group:
                        continue
                    hrs = round(sum(t.hours for t in group), 2)
                    cost = round(sum(t.allocated_cost for t in group), 2)
                    total_cost += cost
                    LedgerRepo.create(
                        conn,
                        CostAndCashLedger(
                            id=None,
                            project_id=pid,
                            entry_type="实际成本",
                            category=ledger_cat,
                            amount=cost,
                            occurred_date=date.today().isoformat(),
                            description=f"{label} 月度{stype}工时分摊归集（{len(group)}条，{hrs}h，待双签提交财资部）",
                            operator=operator or project.project_manager,
                        ),
                        operator=operator or project.project_manager,
                    )
                TimesheetRepo.mark_settled(conn, [int(t.id) for t in approved if t.id is not None])
                settled_projects.append({"project_id": pid, "project_name": project.name, "count": len(approved), "amount": round(total_cost, 2)})
        if not settled_projects:
            raise RuleViolationError("RULE_NO_UNSETTLED_TIMESHEET", "当前没有待归集的已审核工时记录。")
        return {"settled_projects": settled_projects}

    def add_ledger_entry(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        entry_type = str(payload.get("entry_type") or "")
        if entry_type not in LEDGER_CATEGORIES_BY_TYPE:
            raise RuleViolationError("RULE_INVALID_LEDGER_TYPE", f"不支持的台账类型：{entry_type}")
        category = str(payload.get("category") or "").strip()
        allowed_cats = LEDGER_CATEGORIES_BY_TYPE[entry_type]
        if entry_type == "实际成本":
            canon = COST_CATEGORY_MAP.get(category, category)
            if canon not in allowed_cats:
                raise RuleViolationError("RULE_INVALID_LEDGER_CATEGORY", f"「实际成本」不支持科目「{category}」，请选择标准成本科目。")
        elif category not in allowed_cats:
            raise RuleViolationError(
                "RULE_INVALID_LEDGER_CATEGORY",
                f"台账类型「{entry_type}」不允许使用科目「{category}」（允许科目：{'、'.join(allowed_cats)}）。",
            )
        amount = float(payload.get("amount") or 0.0)
        if amount <= 0:
            raise RuleViolationError("RULE_INVALID_AMOUNT", "台账金额必须大于 0。")

        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, f"录入{entry_type}")
            if entry_type in ("实际成本", "现金支出", "分包借款"):
                validate_not_sealed(project, f"新增{entry_type}记录")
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
                    payment_milestone=str(payload.get("payment_milestone") or ""),
                    description=str(payload.get("description") or ""),
                    operator=operator,
                ),
                operator=operator,
            )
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
                validate_not_sealed(project, f"作废{item.entry_type}记录")
            LedgerRepo.void(conn, ledger_id, operator or project.project_manager, reason or "手工纠错作废")
            pid = item.project_id
        return self.queries.get_project_detail(pid)

    def add_change_or_risk(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        record_type = str(payload.get("record_type") or "变更申请")
        title = str(payload.get("title") or "").strip()
        if not title:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "标题不能为空。")

        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, f"发起{record_type}")
            if record_type == "变更申请":
                validate_not_sealed(project, "新增变更申请")

            budget_delta = float(payload.get("impact_budget_delta") or 0.0)
            days_delta = int(payload.get("impact_days_delta") or 0)
            change_level = str(payload.get("change_level") or "")
            alert_level = str(payload.get("alert_level") or ("黄" if record_type == "风险预警" else "蓝"))

            # 第十二条 & 第四十四条：按预算/工期变动幅度自动判定变更分级
            if record_type == "变更申请":
                bl = BaselineRepo.get_current(conn, project_id)
                auto = classify_change_level(
                    budget_delta,
                    days_delta,
                    bl.total_target_cost if bl else project.contract_amount,
                    bl.planned_duration_days if bl else 90,
                )
                if not change_level or auto["change_level"] in ("重要变更", "重大变更"):
                    change_level = auto["change_level"]
                if auto["risk_alert_level"] in ("黄", "橙", "红"):
                    alert_level = auto["risk_alert_level"]

            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            ChangeRiskRepo.create(
                conn,
                ChangeAndRiskRecord(
                    id=None,
                    project_id=project_id,
                    record_type=record_type,
                    change_level=change_level,
                    category=str(payload.get("category") or ("预算" if record_type == "变更申请" else "交付风险")),
                    title=title,
                    description=str(payload.get("description") or ""),
                    impact_budget_delta=budget_delta,
                    impact_days_delta=days_delta,
                    alert_level=alert_level,
                    approval_status="待审批" if record_type == "变更申请" else "整改中",
                    rectification_plan=str(payload.get("rectification_plan") or ""),
                    owner=str(payload.get("owner") or project.project_manager),
                    due_date=str(payload.get("due_date") or ""),
                    progress_pct=int(payload.get("progress_pct") or 0),
                    operator=operator,
                ),
                operator=operator,
            )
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

            if rec.record_type == "变更申请" and new_status == "已批准":
                validate_not_sealed(project, "批准变更并刷新基线")

            ChangeRiskRepo.update(
                conn,
                record_id,
                {
                    "approval_status": new_status,
                    "approver": operator,
                    "rectification_plan": payload.get("rectification_plan", rec.rectification_plan),
                    "alert_level": payload.get("alert_level", rec.alert_level),
                    "owner": payload.get("owner", rec.owner),
                    "due_date": payload.get("due_date", rec.due_date),
                    "progress_pct": 100 if new_status == "已闭环" else payload.get("progress_pct", rec.progress_pct),
                },
                operator=operator,
                reason=reason,
            )

            if (
                rec.record_type == "变更申请"
                and new_status == "已批准"
                and (abs(rec.impact_budget_delta) > 0.001 or rec.impact_days_delta != 0)
            ):
                cur_bl = BaselineRepo.get_current(conn, int(project.id))  # type: ignore[arg-type]
                if cur_bl:
                    new_items = dict(cur_bl.cost_items or {})
                    if new_items:
                        new_items["软硬件采购/租赁费"] = max(
                            0.0, round(float(new_items.get("软硬件采购/租赁费", 0.0)) + rec.impact_budget_delta, 2)
                        )
                    BaselineRepo.create_version(
                        conn,
                        BaselinePlan(
                            id=None,
                            project_id=int(project.id),  # type: ignore[arg-type]
                            version=0,
                            is_current=True,
                            labor_budget=cur_bl.labor_budget,
                            subcontract_budget=cur_bl.subcontract_budget,
                            procurement_budget=max(0.0, round(cur_bl.procurement_budget + rec.impact_budget_delta, 2)),
                            travel_special_budget=cur_bl.travel_special_budget,
                            indirect_tax_budget=cur_bl.indirect_tax_budget,
                            total_target_cost=0.0,
                            planned_duration_days=max(1, cur_bl.planned_duration_days + rec.impact_days_delta),
                            actual_elapsed_days=cur_bl.actual_elapsed_days,
                            etc_cost=cur_bl.etc_cost,
                            cost_items=new_items,
                            milestones=cur_bl.milestones,
                            payment_plan=cur_bl.payment_plan,
                            change_reason=f"变更单 #{rec.id}「{rec.title}」获批自动刷新基线（预算 {rec.impact_budget_delta:+,.2f}，工期 {rec.impact_days_delta:+d} 天）",
                            created_by=operator,
                        ),
                        operator=operator,
                    )
            pid = rec.project_id
        return self.queries.get_project_detail(pid)

    def void_change_or_risk(self, record_id: int, operator: str, reason: str = "") -> Dict[str, Any]:
        with self.db.transaction() as conn:
            rec = ChangeRiskRepo.get(conn, record_id)
            if not rec:
                raise KeyError(f"记录 ID {record_id} 不存在或已作废")
            if rec.record_type == "变更申请" and rec.approval_status == "已批准":
                raise RuleViolationError("RULE_VOID_APPROVED_CHANGE", "已批准并生效的变更申请不允许作废。")
            ChangeRiskRepo.void(conn, record_id, operator or "项目经理", reason or "作废误录备忘")
            pid = rec.project_id
        return self.queries.get_project_detail(pid)

    def update_settlement(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, "更新验收与决算信息")
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            ledgers = LedgerRepo.list_by_project(conn, project_id)

            updates = dict(payload)
            if "final_revenue" not in updates or updates["final_revenue"] is None:
                recognized = sum(x.amount for x in ledgers if x.entry_type == "收入确认")
                updates["final_revenue"] = recognized if recognized > 0 else project.contract_amount
            if "final_cost" not in updates or updates["final_cost"] is None:
                updates["final_cost"] = sum(x.amount for x in ledgers if x.entry_type == "实际成本")

            SettlementRepo.upsert(conn, project_id, updates, operator=operator, reason=str(updates.get("reason") or "更新验收、决算与归档信息"))
        return self.queries.get_project_detail(project_id)
