"""事务型写用例服务（所有跨表写入均在单一 UnitOfWork 原子事务内执行）。"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional

from pmp.application.analytics_query import AnalyticsQuery
from pmp.domain.config import DEFAULT_TARGET_MARGIN_RATE
from pmp.domain.models import BaselinePlan, ChangeAndRiskRecord, CostAndCashLedger, Project, TimesheetEntry
from pmp.domain.rules import (
    RuleViolationError,
    calculate_timesheet_allocation,
    validate_not_sealed,
    validate_project_initiated,
    validate_status_transition,
)
from pmp.infra.database import Database, now_iso
from pmp.infra.repos import (
    BaselineRepo,
    ChangeRiskRepo,
    LedgerRepo,
    ProjectRepo,
    SettlementRepo,
    TimesheetRepo,
)


class ProjectCommands:
    """写用例服务：串联 5 大制度硬规则、跨表原子事务与审计留痕。"""

    def __init__(self, db: Database, queries: AnalyticsQuery) -> None:
        self.db = db
        self.queries = queries

    def create_project(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        operator = str(payload.get("operator") or payload.get("project_manager") or "项目经理").strip()
        name = str(payload.get("name") or "").strip()
        if not name:
            raise RuleViolationError("RULE_REQUIRED_FIELD", "项目名称不能为空。")

        desired_status = str(payload.get("status") or "商机筹备")
        project_code = str(payload.get("project_code") or "").strip()
        baseline_data = payload.get("baseline")

        if desired_status == "已立项执行":
            if not project_code:
                raise RuleViolationError("RULE_1_NO_PROJECT_CODE", "直接立项执行必须填写正式项目编号。")
            if not baseline_data:
                raise RuleViolationError("RULE_1_NO_BASELINE", "直接立项执行必须同时录入首版目标基线。")

        proj = Project(
            id=None,
            project_code=project_code,
            name=name,
            source=str(payload.get("source") or "集团外"),
            decision_type=str(payload.get("decision_type") or "非战略"),
            scale_level=str(payload.get("scale_level") or "中型"),
            business_type=str(payload.get("business_type") or "系统集成"),
            contract_amount=float(payload.get("contract_amount") or 0.0),
            target_margin_rate=float(payload.get("target_margin_rate") or DEFAULT_TARGET_MARGIN_RATE),
            project_manager=str(payload.get("project_manager") or "未指定"),
            branch=str(payload.get("branch") or "华东分公司"),
            status=desired_status,
        )

        with self.db.transaction() as conn:
            created = ProjectRepo.create(conn, proj, operator=operator, reason=str(payload.get("reason") or "新建项目主档"))
            pid = int(created.id)  # type: ignore[arg-type]
            if baseline_data:
                self._insert_baseline(conn, pid, baseline_data, operator)

        return self.queries.get_project_detail(pid)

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

            validate_status_transition(
                project=project,
                target_status=target_status,
                project_code=project_code,
                has_baseline=baseline is not None,
                settlement=settlement,
                actual_received=received,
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
            planned_duration_days=int(data.get("planned_duration_days") or 90),
            actual_elapsed_days=int(data.get("actual_elapsed_days") or 0),
            etc_cost=float(data.get("etc_cost") or 0.0),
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

    def settle_timesheets(self, project_id: int, operator: str, month_label: str = "") -> Dict[str, Any]:
        """单一原子事务：写入月度人工分摊台账 + 标记工时已归集。"""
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

            total_hours = round(sum(t.hours for t in approved), 2)
            total_cost = round(sum(t.allocated_cost for t in approved), 2)
            label = month_label or date.today().strftime("%Y-%m")
            LedgerRepo.create(
                conn,
                CostAndCashLedger(
                    id=None,
                    project_id=project_id,
                    entry_type="实际成本",
                    category="人力成本",
                    amount=total_cost,
                    occurred_date=date.today().isoformat(),
                    description=f"{label} 月度工时人工分摊归集（共 {len(approved)} 条工时，合计 {total_hours} 小时）",
                    operator=operator or project.project_manager,
                ),
                operator=operator or project.project_manager,
            )
            TimesheetRepo.mark_settled(conn, [int(t.id) for t in approved if t.id is not None])
        return self.queries.get_project_detail(project_id)

    def add_ledger_entry(self, project_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
        entry_type = str(payload.get("entry_type") or "")
        if entry_type not in ("实际成本", "收入确认", "开票记录", "回款到账", "现金支出"):
            raise RuleViolationError("RULE_INVALID_LEDGER_TYPE", f"不支持的台账类型：{entry_type}")
        amount = float(payload.get("amount") or 0.0)
        if amount <= 0:
            raise RuleViolationError("RULE_INVALID_AMOUNT", "台账金额必须大于 0。")

        with self.db.transaction() as conn:
            project = ProjectRepo.get(conn, project_id)
            if not project:
                raise KeyError(f"项目 ID {project_id} 不存在")
            validate_project_initiated(project, f"录入{entry_type}")
            if entry_type in ("实际成本", "现金支出"):
                validate_not_sealed(project, f"新增{entry_type}记录")
            operator = str(payload.get("operator") or project.project_manager or "财务/项目经理")
            LedgerRepo.create(
                conn,
                CostAndCashLedger(
                    id=None,
                    project_id=project_id,
                    entry_type=entry_type,
                    category=str(payload.get("category") or "其他"),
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
            operator = str(payload.get("operator") or project.project_manager or "项目经理")
            ChangeRiskRepo.create(
                conn,
                ChangeAndRiskRecord(
                    id=None,
                    project_id=project_id,
                    record_type=record_type,
                    change_level=str(payload.get("change_level") or ("一般变更" if record_type == "变更申请" else "")),
                    category=str(payload.get("category") or ("预算" if record_type == "变更申请" else "交付风险")),
                    title=title,
                    description=str(payload.get("description") or ""),
                    impact_budget_delta=float(payload.get("impact_budget_delta") or 0.0),
                    impact_days_delta=int(payload.get("impact_days_delta") or 0),
                    alert_level=str(payload.get("alert_level") or ("黄" if record_type == "风险预警" else "蓝")),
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
        """单一原子事务：审批变更单 + 自动生成新版基线快照。"""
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
                            milestones=cur_bl.milestones,
                            payment_plan=cur_bl.payment_plan,
                            change_reason=f"变更单 #{rec.id}「{rec.title}」获批自动刷新基线（预算 {rec.impact_budget_delta:+,.2f}，工期 {rec.impact_days_delta:+d} 天）",
                            created_by=operator,
                        ),
                        operator=operator,
                    )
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
