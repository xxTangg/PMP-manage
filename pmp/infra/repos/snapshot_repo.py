"""项目历史经营体检快照仓储（支持按时间轴回看与两期对比）。"""

from __future__ import annotations

import json
import sqlite3
from typing import Dict, List, Optional

from pmp.domain.models import ProjectSnapshot
from pmp.infra.database import now_iso


class SnapshotRepo:
    @staticmethod
    def _from_row(row: sqlite3.Row) -> ProjectSnapshot:
        return ProjectSnapshot(
            id=row["id"],
            project_id=row["project_id"],
            import_batch_id=row["import_batch_id"],
            snapshot_date=row["snapshot_date"],
            baseline=json.loads(row["baseline_json"]),
            project_status=row["project_status"],
            rule_version=row["rule_version"],
            amount_scope=row["amount_scope"],
            original_baseline_version=row["original_baseline_version"],
            current_baseline_version=row["current_baseline_version"],
            metrics=json.loads(row["metrics_json"] or "{}"),
            findings=json.loads(row["findings_json"] or "[]"),
            data_gaps=json.loads(row["data_gaps_json"] or "[]"),
            source_summary=json.loads(row["source_summary_json"] or "{}"),
            note=row["note"],
            created_by=row["created_by"],
            created_at=row["created_at"],
        )

    @classmethod
    def create(cls, conn: sqlite3.Connection, snap: ProjectSnapshot) -> ProjectSnapshot:
        ts = now_iso()
        cur = conn.execute(
            """
            INSERT INTO project_snapshots (
                project_id, import_batch_id, snapshot_date, rule_version, amount_scope,
                original_baseline_version, current_baseline_version,
                metrics_json, findings_json, data_gaps_json, source_summary_json,
                note, created_by, created_at, baseline_json, project_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                snap.project_id,
                snap.import_batch_id,
                snap.snapshot_date,
                snap.rule_version,
                snap.amount_scope,
                int(snap.original_baseline_version),
                int(snap.current_baseline_version),
                json.dumps(snap.metrics or {}, ensure_ascii=False),
                json.dumps(snap.findings or [], ensure_ascii=False),
                json.dumps(snap.data_gaps or [], ensure_ascii=False),
                json.dumps(snap.source_summary or {}, ensure_ascii=False),
                snap.note or "",
                snap.created_by or "",
                ts,
                json.dumps(snap.baseline, ensure_ascii=False),
                snap.project_status,
            ),
        )
        sid = int(cur.lastrowid)
        return cls._from_row(conn.execute("SELECT * FROM project_snapshots WHERE id = ?", (sid,)).fetchone())

    @classmethod
    def list_by_project(cls, conn: sqlite3.Connection, project_id: int, limit: int = 30, as_of: str = "") -> List[ProjectSnapshot]:
        rows = conn.execute(
            "SELECT * FROM project_snapshots WHERE project_id = ? AND (? = '' OR snapshot_date <= ?) "
            "ORDER BY snapshot_date DESC, id DESC LIMIT ?",
            (project_id, as_of, as_of, limit),
        ).fetchall()
        return [cls._from_row(r) for r in rows]

    @classmethod
    def get(cls, conn: sqlite3.Connection, snapshot_id: int) -> Optional[ProjectSnapshot]:
        row = conn.execute("SELECT * FROM project_snapshots WHERE id = ?", (snapshot_id,)).fetchone()
        return cls._from_row(row) if row else None

    @classmethod
    def map_latest_two_by_project(cls, conn: sqlite3.Connection, as_of: str = "") -> Dict[int, List[ProjectSnapshot]]:
        rows = conn.execute(
            "SELECT * FROM project_snapshots WHERE (? = '' OR snapshot_date <= ?) "
            "ORDER BY project_id ASC, snapshot_date DESC, id DESC", (as_of, as_of),
        ).fetchall()
        result: Dict[int, List[ProjectSnapshot]] = {}
        for r in rows:
            pid = int(r["project_id"])
            bucket = result.setdefault(pid, [])
            if len(bucket) < 2:
                bucket.append(cls._from_row(r))
        return result


    @classmethod
    def group_month_end(cls, conn: sqlite3.Connection, cutoff: str) -> Dict[int, List[ProjectSnapshot]]:
        rows = conn.execute(
            """SELECT * FROM (
                   SELECT *, ROW_NUMBER() OVER (
                       PARTITION BY project_id, substr(snapshot_date, 1, 7) ORDER BY snapshot_date DESC, id DESC
                   ) AS monthly_rank
                   FROM project_snapshots WHERE snapshot_date <= ?
               ) WHERE monthly_rank = 1 ORDER BY project_id, snapshot_date""",
            (cutoff,),
        )
        grouped: Dict[int, List[ProjectSnapshot]] = {}
        for row in rows:
            snap = cls._from_row(row)
            grouped.setdefault(snap.project_id, []).append(snap)
        return grouped
