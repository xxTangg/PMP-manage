"""服务端统一访问控制（RBAC + 项目/部门行级隔离 + 前端上下文仅可缩小范围）。"""

from __future__ import annotations

import json
import os
import sqlite3
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Set


FULL_ACCESS_ROLES = {"executive", "pmo", "finance", "biz_ops", "admin"}
VALID_ROLES = FULL_ACCESS_ROLES | {"branch", "pm", "viewer"}

# 敏感或受限字段按角色控制（可扩展）
ROLE_RESTRICTED_FIELDS: Dict[str, Set[str]] = {
    "viewer": {"bid_budget", "low_margin_approved", "confidential_approved"},
}


class AccessDeniedError(PermissionError):
    """服务端权限校验拒绝时抛出的异常（映射 HTTP 403）。"""


@dataclass(frozen=True)
class AccessContext:
    """不可变服务端访问上下文：决定用户可访问的项目集合、部门范围与字段边界。"""

    user_id: str = "system_executive"
    display_name: str = "公司领导"
    role: str = "executive"
    branch: str = ""
    allowed_branches: Optional[frozenset[str]] = None
    allowed_project_ids: Optional[frozenset[int]] = None
    restricted_fields: frozenset[str] = field(default_factory=frozenset)

    @property
    def is_full_access(self) -> bool:
        return (
            self.role in FULL_ACCESS_ROLES
            and self.allowed_branches is None
            and self.allowed_project_ids is None
        )

    @property
    def is_restricted(self) -> bool:
        return not self.is_full_access

    def can_access_project(self, project_id: int) -> bool:
        if self.allowed_project_ids is None:
            return True
        return int(project_id) in self.allowed_project_ids

    def require_project(self, project_id: int, action: str = "访问该项目") -> None:
        if not self.can_access_project(project_id):
            raise AccessDeniedError(
                f"当前身份（{self.display_name} / {self.role}）无权{action}（项目 ID: {project_id}）。"
            )

    def can_access_branch(self, branch: str) -> bool:
        if self.allowed_branches is None:
            return True
        return (branch or "").strip() in self.allowed_branches

    def filter_project_summaries(self, summaries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        if self.is_full_access:
            return summaries
        out: List[Dict[str, Any]] = []
        for item in summaries:
            proj = item.get("project") if isinstance(item, dict) else None
            pid = int(proj["id"]) if isinstance(proj, dict) and proj.get("id") is not None else int(item.get("id") or 0)
            if self.can_access_project(pid):
                out.append(item)
        return out

    def narrow_with_frontend_scope(
        self,
        *,
        project_id: Optional[int] = None,
        branch: str = "",
    ) -> "AccessContext":
        """前端上下文仅能缩小查询范围，绝不可扩大服务端授权边界。"""
        next_pids = self.allowed_project_ids
        next_branches = self.allowed_branches

        if project_id is not None:
            pid = int(project_id)
            if not self.can_access_project(pid):
                raise AccessDeniedError(
                    f"前端传入的项目上下文（项目 ID: {pid}）超出当前身份授权范围，已拒绝扩大访问。"
                )
            next_pids = frozenset({pid})

        br = (branch or "").strip()
        if br:
            if not self.can_access_branch(br):
                raise AccessDeniedError(
                    f"前端传入的分支上下文「{br}」超出当前身份授权范围，已拒绝扩大访问。"
                )
            next_branches = frozenset({br})

        return AccessContext(
            user_id=self.user_id,
            display_name=self.display_name,
            role=self.role,
            branch=br or self.branch,
            allowed_branches=next_branches,
            allowed_project_ids=next_pids,
            restricted_fields=self.restricted_fields,
        )

    def to_summary(self) -> Dict[str, Any]:
        return {
            "user_id": self.user_id,
            "display_name": self.display_name,
            "role": self.role,
            "branch": self.branch,
            "is_full_access": self.is_full_access,
            "allowed_branches": sorted(self.allowed_branches) if self.allowed_branches is not None else None,
            "allowed_project_count": len(self.allowed_project_ids) if self.allowed_project_ids is not None else None,
            "restricted_fields": sorted(self.restricted_fields),
        }

    def to_dict(self) -> Dict[str, Any]:
        return self.to_summary()


def narrow_with_frontend_scope(
    ctx: AccessContext,
    *,
    requested_project_ids: Optional[Iterable[int]] = None,
    requested_branches: Optional[Iterable[str]] = None,
) -> AccessContext:
    """前端传入的范围只能收窄服务端授权边界，若试图越权扩大则抛出 AccessDeniedError。"""
    next_pids = ctx.allowed_project_ids
    next_branches = ctx.allowed_branches

    if requested_project_ids:
        req_pids = [int(x) for x in requested_project_ids if str(x).isdigit()]
        for pid in req_pids:
            if not ctx.can_access_project(pid):
                raise AccessDeniedError(
                    f"前端传入的项目范围（项目 ID: {pid}）超出当前身份授权范围，已拒绝扩大访问。"
                )
        next_pids = frozenset(req_pids)

    if requested_branches:
        req_brs = [str(b).strip() for b in requested_branches if str(b).strip()]
        for br in req_brs:
            if not ctx.can_access_branch(br):
                raise AccessDeniedError(
                    f"前端传入的分支范围「{br}」超出当前身份授权范围，已拒绝扩大访问。"
                )
        next_branches = frozenset(req_brs)

    return AccessContext(
        user_id=ctx.user_id,
        display_name=ctx.display_name,
        role=ctx.role,
        branch=ctx.branch,
        allowed_branches=next_branches,
        allowed_project_ids=next_pids,
        restricted_fields=ctx.restricted_fields,
    )


DEFAULT_FULL_ACCESS = AccessContext()


def _load_configured_users() -> Dict[str, Dict[str, Any]]:
    raw = (os.getenv("PMP_USERS_JSON") or "").strip()
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def resolve_project_ids_for_scope(
    conn: sqlite3.Connection,
    *,
    role: str,
    display_name: str = "",
    allowed_branches: Optional[Iterable[str]] = None,
    explicit_project_ids: Optional[Iterable[int]] = None,
) -> Optional[frozenset[int]]:
    """根据服务端可信身份从数据库解析允许访问的项目 ID 集合（None 表示全库可见）。"""
    if role in FULL_ACCESS_ROLES and allowed_branches is None and explicit_project_ids is None:
        return None

    clauses: List[str] = []
    params: List[Any] = []

    if allowed_branches is not None:
        brs = [str(b).strip() for b in allowed_branches if str(b).strip()]
        if not brs:
            return frozenset()
        placeholders = ",".join("?" for _ in brs)
        clauses.append(f"branch IN ({placeholders})")
        params.extend(brs)

    if role == "pm":
        owner = (display_name or "").strip()
        if owner:
            clauses.append("(project_manager = ? OR sales_owner = ? OR tech_owner = ?)")
            params.extend([owner, owner, owner])
        elif explicit_project_ids is None:
            return frozenset()

    if role == "viewer" and allowed_branches is None and explicit_project_ids is None:
        return frozenset()

    if explicit_project_ids is not None:
        epids = [int(x) for x in explicit_project_ids if str(x).isdigit()]
        if not epids:
            return frozenset()
        placeholders = ",".join("?" for _ in epids)
        clauses.append(f"id IN ({placeholders})")
        params.extend(epids)

    if not clauses:
        return None

    sql = f"SELECT id FROM projects WHERE {' AND '.join(clauses)}"
    rows = conn.execute(sql, params).fetchall()
    return frozenset(int(r["id"]) for r in rows)


def build_access_context(
    conn: sqlite3.Connection,
    *,
    user_id: str = "",
    role: str = "",
    display_name: str = "",
    branch: str = "",
    explicit_project_ids: Optional[Iterable[int]] = None,
) -> AccessContext:
    """构建服务端可信 AccessContext（服务端用户目录优先，前端参数仅可收窄范围）。"""
    users_cfg = _load_configured_users()
    uid = (user_id or "").strip()
    cfg = users_cfg.get(uid) if uid else None

    if isinstance(cfg, dict):
        eff_role = str(cfg.get("role") or "viewer").strip().lower()
        if eff_role not in VALID_ROLES:
            eff_role = "viewer"
        eff_name = str(cfg.get("display_name") or uid).strip()
        cfg_branches = cfg.get("branches")
        eff_branches: Optional[frozenset[str]] = (
            frozenset(str(b).strip() for b in cfg_branches if str(b).strip())
            if isinstance(cfg_branches, list)
            else None
        )
        cfg_pids = cfg.get("project_ids")
        eff_explicit_pids = cfg_pids if isinstance(cfg_pids, list) else None
    else:
        if uid and users_cfg:
            # P0.3: 服务端已配置用户目录时，未知 user_id 绝不授予默认全库权限，也不信任前端伪造角色
            eff_role = "viewer"
            eff_name = uid
            eff_branches = frozenset()
            eff_explicit_pids = []
        else:
            eff_role = (role or ("viewer" if uid else "executive")).strip().lower()
            if eff_role not in VALID_ROLES:
                eff_role = "viewer"
            eff_name = (display_name or uid or "公司领导").strip()
            eff_branches = frozenset({branch.strip()}) if branch.strip() else None
            eff_explicit_pids = explicit_project_ids

    if eff_role == "branch" and eff_branches is None:
        # 分支负责人必须绑定具体分支，未绑定则无权访问任何项目
        eff_branches = frozenset()

    allowed_pids = resolve_project_ids_for_scope(
        conn,
        role=eff_role,
        display_name=eff_name,
        allowed_branches=eff_branches,
        explicit_project_ids=eff_explicit_pids,
    )
    restricted = frozenset(ROLE_RESTRICTED_FIELDS.get(eff_role, set()))
    eff_branch = next(iter(eff_branches), "") if eff_branches and len(eff_branches) == 1 else branch.strip()

    ctx = AccessContext(
        user_id=uid or f"role:{eff_role}",
        display_name=eff_name,
        role=eff_role,
        branch=eff_branch,
        allowed_branches=eff_branches,
        allowed_project_ids=allowed_pids,
        restricted_fields=restricted,
    )
    # 若服务端用户目录已授权，客户端传入的 branch / explicit_project_ids 仅允许在授权边界内收窄
    if isinstance(cfg, dict):
        req_brs = [branch.strip()] if branch.strip() else None
        req_pids = list(explicit_project_ids) if explicit_project_ids is not None else None
        if req_brs or req_pids is not None:
            ctx = narrow_with_frontend_scope(ctx, requested_project_ids=req_pids, requested_branches=req_brs)
    return ctx


def resolve_access_context_from_request(request: Any, db: Any) -> AccessContext:
    """从 FastAPI Request 提取服务端可信身份并解析 AccessContext。"""
    headers = getattr(request, "headers", {}) or {}
    uid = str(headers.get("x-pmp-user") or "").strip()
    role = str(headers.get("x-pmp-role") or "").strip().lower()
    display_name = str(headers.get("x-pmp-user-name") or "").strip()
    branch = str(headers.get("x-pmp-branch") or "").strip()
    raw_pids = str(headers.get("x-pmp-project-ids") or "").strip()

    auth_required = (os.getenv("PMP_AUTH_REQUIRED") or "").strip().lower() in ("1", "true", "yes")
    if auth_required and not uid and not role:
        raise AccessDeniedError("服务端已启用强制身份鉴权（PMP_AUTH_REQUIRED=1），请提供有效身份凭据。")

    if not uid and not role and not branch and not raw_pids:
        return DEFAULT_FULL_ACCESS

    explicit_pids: Optional[List[int]] = None
    if raw_pids:
        explicit_pids = [int(x.strip()) for x in raw_pids.split(",") if x.strip().isdigit()]

    with db.read_session() as conn:
        return build_access_context(
            conn,
            user_id=uid,
            role=role or ("viewer" if uid else "executive"),
            display_name=display_name,
            branch=branch,
            explicit_project_ids=explicit_pids,
        )


def require_project_access_from_request(request: Any, db: Any, project_id: int, action: str = "访问该项目") -> AccessContext:
    """统一校验请求对指定项目的访问权限，越权直接抛出 AccessDeniedError (HTTP 403)。"""
    ctx = resolve_access_context_from_request(request, db)
    ctx.require_project(int(project_id), action=action)
    return ctx
