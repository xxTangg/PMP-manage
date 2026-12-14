import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getSmoothStepPath,
  useNodesState,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import dagre from 'dagre'
import type {
  CatalogData,
  CatalogHandoff,
  CatalogObject,
  CatalogProcess,
  CatalogRule,
  CatalogStep,
  GraphAttachmentItem,
  GraphCostAttribution,
  GraphFieldGap,
  GraphFieldLineageItem,
  GraphRuleAlert,
  GraphStageState,
  ProjectListItem,
  ProjectSemanticEvidence,
} from './types'

type ViewMode = 'network' | 'flow' | 'objects'
type RightTab = 'inspector' | 'ledger'
type LedgerKind = 'all' | 'object' | 'role' | 'action' | 'event' | 'rule' | 'state'

const LEDGER_META: Record<Exclude<LedgerKind, 'all'>, { label: string; color: string }> = {
  object: { label: '业务对象', color: '#2563eb' },
  role: { label: '业务角色', color: '#7c3aed' },
  action: { label: '业务行为', color: '#059669' },
  event: { label: '业务事件', color: '#d97706' },
  rule: { label: '业务规则', color: '#dc2626' },
  state: { label: '业务状态', color: '#0891b2' },
}

const PROCESS_COLORS = [
  '#2563eb', '#0d9488', '#4f46e5', '#d97706', '#0284c7',
  '#7c3aed', '#dc2626', '#059669', '#0f766e', '#475569',
]

const ROLE_COLORS = [
  '#2563eb', '#0d9488', '#7c3aed', '#d97706', '#0284c7', '#db2777', '#059669', '#475569',
]

const TABLE_GROUP_LABELS: Record<string, string> = {
  projects: '项目与立项',
  contracts: '合同与分包',
  baseline_plans: '基线与计划',
  cost_and_cash_ledger: '成本与资金',
  settlement_and_closeout: '验收与决算',
  change_and_risk_records: '变更与风险',
  timesheet_entries: '工时与人工',
  labor_allocations: '工时与人工',
  process_settlements: '结算与开票',
  invoice_trackings: '结算与开票',
  evidence_items: '凭据与专项',
  ontology_rules: '制度依据',
}

const GROUP_COLORS: Record<string, string> = {
  项目与立项: '#2563eb',
  合同与分包: '#0d9488',
  基线与计划: '#4f46e5',
  成本与资金: '#d97706',
  验收与决算: '#059669',
  变更与风险: '#dc2626',
  工时与人工: '#7c3aed',
  结算与开票: '#0284c7',
  凭据与专项: '#475569',
  制度依据: '#64748b',
}

function getGroupName(table?: string) {
  return (table && TABLE_GROUP_LABELS[table]) || '其他对象'
}

function formatWan(amount?: number): string {
  const val = Number(amount || 0)
  if (!Number.isFinite(val) || Math.abs(val) < 1) return '¥0'
  return `¥${(val / 10000).toFixed(2)}万`
}

function getStageStatusMeta(st: GraphStageState): { label: string; tone: 'green' | 'red' | 'amber' | 'gray' } {
  const c = (st.color || 'gray').toLowerCase()
  if (c === 'red') {
    return {
      label: st.inversion_count > 0 ? '流程倒挂' : st.status || st.state || '严重阻塞',
      tone: 'red',
    }
  }
  if (c === 'orange' || c === 'yellow') {
    return { label: st.status || st.state || '异常预警', tone: 'amber' }
  }
  if (c === 'green') {
    return { label: st.status || st.state || '已完成', tone: 'green' }
  }
  return { label: st.status || st.state || '待前置', tone: 'gray' }
}

function normalizeAttCodes(atts?: GraphFieldLineageItem['attachments']): string[] {
  if (!atts || !atts.length) return []
  return atts
    .map((a) => (typeof a === 'string' ? a : a.code || (a.no ? `附件${a.no}` : '')))
    .filter(Boolean)
}

// ---------- Custom Node Components (AutoOnto-style cards + Start/End + Upstream/Downstream Portals) ----------

type TerminalNodeData = {
  kind: 'start' | 'end'
  label: string
  orientation: 'TB' | 'LR'
  dim?: boolean
}
type TerminalFlowNode = Node<TerminalNodeData, 'terminal'>

function TerminalCard({ data }: NodeProps<TerminalFlowNode>) {
  const isTB = data.orientation === 'TB'
  return (
    <div
      className={`rfpm-terminal ${data.kind === 'start' ? 'is-start' : 'is-end'}${isTB ? '' : ' is-circle'}`}
      style={{ opacity: data.dim ? 0.25 : 1 }}
    >
      <Handle
        id="in"
        type="target"
        position={isTB ? Position.Top : Position.Left}
        className="rfpm-handle"
      />
      {isTB && <span className="rfpm-terminal-dot" />}
      <span>{data.label}</span>
      <Handle
        id="out"
        type="source"
        position={isTB ? Position.Bottom : Position.Right}
        className="rfpm-handle"
      />
    </div>
  )
}

type PortalNodeData = {
  direction: 'up' | 'down'
  processId: string
  processName: string
  subtitle: string
  boundLabel: string
  onOpenProcess: (pid: string) => void
  dim?: boolean
}
type PortalFlowNode = Node<PortalNodeData, 'portal'>

function PortalCard({ data }: NodeProps<PortalFlowNode>) {
  const isUp = data.direction === 'up'
  return (
    <div
      className={`rfpm-portal ${isUp ? 'is-up' : 'is-down'}`}
      style={{ opacity: data.dim ? 0.22 : 1 }}
      title={`点击进入${isUp ? '上游' : '下游'}流程：${data.processName}`}
      onClick={(e) => {
        e.stopPropagation()
        data.onOpenProcess(data.processId)
      }}
    >
      {!isUp && <Handle id="in" type="target" position={Position.Left} className="rfpm-handle" />}
      <div className="rfpm-portal-head">
        <span>{isUp ? '← 上游流程' : '下游流程 →'}</span>
        <span>{data.boundLabel}</span>
      </div>
      <div className="rfpm-portal-body">
        <div className="rfpm-portal-title">{data.processName}</div>
        <div className="rfpm-portal-sub" title={data.subtitle}>
          {data.subtitle}
        </div>
      </div>
      {isUp && <Handle id="out" type="source" position={Position.Right} className="rfpm-handle" />}
    </div>
  )
}

type ProcessNodeData = {
  index: number
  proc: CatalogProcess
  color: string
  relation?: 'up' | 'down' | 'both' | null
  dim?: boolean
}
type ProcessFlowNode = Node<ProcessNodeData, 'process'>

function ProcessCard({ data, selected }: NodeProps<ProcessFlowNode>) {
  const { index, proc, color, relation, dim } = data
  return (
    <div
      className={`rfpm-card${selected ? ' is-selected' : ''}`}
      style={{ borderColor: color, opacity: dim ? 0.22 : 1 }}
    >
      <Handle id="in" type="target" position={Position.Top} className="rfpm-handle" />
      <Handle id="back-in" type="target" position={Position.Right} className="rfpm-handle" />
      <div className="rfpm-card-head" style={{ background: color }}>
        <span className="rfpm-card-head-left">
          <span className="rfpm-card-pill">{String(index + 1).padStart(2, '0')}</span>
          <span>业务流程</span>
        </span>
        {relation ? (
          <span className={`rfpm-rel-tag is-${relation}`}>
            {relation === 'up' ? '上游' : relation === 'down' ? '下游' : '上下游'}
          </span>
        ) : (
          <span className="rfpm-card-pill">{proc.version}</span>
        )}
      </div>
      <div className="rfpm-card-body">
        <div className="rfpm-card-title" title={proc.name}>
          {proc.name}
        </div>
        <div className="rfpm-card-meta">
          <span className="rfpm-card-tag">{proc.step_count} 个活动</span>
          <span>
            上游 {proc.incoming_count} · 下游 {proc.outgoing_count}
          </span>
        </div>
      </div>
      <Handle id="out" type="source" position={Position.Bottom} className="rfpm-handle" />
      <Handle id="back-out" type="source" position={Position.Right} className="rfpm-handle" />
    </div>
  )
}

type StepNodeData = {
  step: CatalogStep
  color: string
  rules: { id: string; name: string; executable?: boolean }[]
  handoffs: { target_model_id: string; target_name: string }[]
  onOpenProcess: (pid: string) => void
  dim?: boolean
  runtimeStage?: GraphStageState
  runtimeAlertCount?: number
  runtimeOverrunAmount?: number
  runtimeGapCount?: number
  runtimeOverdueDays?: number
}
type StepFlowNode = Node<StepNodeData, 'step'>

function formatObjPreview(items: { id: string; name: string }[]): string {
  if (items.length <= 2) return items.map((o) => o.name).join('、')
  return `${items
    .slice(0, 2)
    .map((o) => o.name)
    .join('、')} +${items.length - 2}`
}

function estimateStepHeight(
  step: CatalogStep,
  handoffCount: number,
  ruleCount: number,
  hasRuntime = false
): number {
  const base = 50
  const titleLines = Math.max(1, Math.ceil(step.name.length / 13))
  const ioRows = (step.inputs.length > 0 ? 1 : 0) + (step.outputs.length > 0 ? 1 : 0)
  const ioHeight = Math.max(1, ioRows) * 20
  const runtimeHeight = hasRuntime ? 24 : 0
  const ruleHeight = ruleCount > 0 ? 24 + Math.min(2, ruleCount) * 18 + (ruleCount > 2 ? 14 : 0) : 0
  const handoffHeight = handoffCount > 0 ? 8 + handoffCount * 26 : 0
  return Math.max(108, base + titleLines * 20 + ioHeight + runtimeHeight + ruleHeight + handoffHeight + 12)
}

function StepCard({ data, selected }: NodeProps<StepFlowNode>) {
  const {
    step,
    color,
    rules,
    handoffs,
    onOpenProcess,
    dim,
    runtimeStage,
    runtimeAlertCount,
    runtimeOverrunAmount,
    runtimeGapCount,
    runtimeOverdueDays,
  } = data
  const hasIO = step.inputs.length > 0 || step.outputs.length > 0
  const stageMeta = runtimeStage ? getStageStatusMeta(runtimeStage) : null
  const hasRuntime = Boolean(
    stageMeta ||
      (runtimeAlertCount || 0) > 0 ||
      (runtimeOverrunAmount || 0) > 0 ||
      (runtimeGapCount || 0) > 0 ||
      (runtimeOverdueDays || 0) > 0
  )
  const runtimeCls =
    stageMeta?.tone === 'red' || (runtimeOverdueDays || 0) > 0
      ? ' is-runtime-red'
      : stageMeta?.tone === 'amber' || (runtimeGapCount || 0) > 0
        ? ' is-runtime-amber'
        : stageMeta?.tone === 'green'
          ? ' is-runtime-green'
          : ''
  return (
    <div
      className={`rfpm-card is-step${selected ? ' is-selected' : ''}${runtimeCls}`}
      style={{ borderLeftColor: stageMeta?.tone === 'red' ? '#dc2626' : color, opacity: dim ? 0.22 : 1 }}
    >
      <Handle id="in" type="target" position={Position.Left} className="rfpm-handle" />
      <Handle id="top-in" type="target" position={Position.Top} className="rfpm-handle" />
      <Handle id="top-out" type="source" position={Position.Top} className="rfpm-handle" />
      <Handle id="bottom-in" type="target" position={Position.Bottom} className="rfpm-handle" />
      <Handle id="bottom-out" type="source" position={Position.Bottom} className="rfpm-handle" />

      <div className="rfpm-step-head">
        <span className="rfpm-step-code" style={{ background: `${color}18`, color }}>
          {step.code}
        </span>
        <span className="rfpm-step-badges">
          {step.co_roles.length > 0 && (
            <span className="rfpm-step-pill" title={`协同角色：${step.co_roles.join('、')}`}>
              协同 {step.co_roles.length}
            </span>
          )}
          {step.rule_ids.length > 0 && (
            <span className="rfpm-step-pill is-rule">{step.rule_ids.length}规则</span>
          )}
        </span>
      </div>

      <div className="rfpm-step-title">{step.name}</div>

      {hasRuntime && (
        <div className="rfpm-step-runtime">
          {stageMeta && <span className={`rfpm-runtime-pill is-${stageMeta.tone}`}>{stageMeta.label}</span>}
          {(runtimeOverdueDays || 0) > 0 && (
            <span className="rfpm-runtime-pill is-red">超时 {runtimeOverdueDays}天</span>
          )}
          {(runtimeGapCount || 0) > 0 && (
            <span className="rfpm-runtime-pill is-amber">缺{runtimeGapCount}项</span>
          )}
          {(runtimeAlertCount || 0) > 0 && (
            <span className="rfpm-runtime-pill is-red">{runtimeAlertCount}违规</span>
          )}
          {(runtimeOverrunAmount || 0) > 0 && (
            <span className="rfpm-runtime-pill is-amber">超支 {formatWan(runtimeOverrunAmount)}</span>
          )}
        </div>
      )}

      <div className="rfpm-step-io-list">
        {step.inputs.length > 0 && (
          <div className="rfpm-step-io" title={`输入：${step.inputs.map((o) => o.name).join('、')}`}>
            <span className="rfpm-io-tag is-in">入</span>
            <span className="rfpm-io-text">{formatObjPreview(step.inputs)}</span>
          </div>
        )}
        {step.outputs.length > 0 && (
          <div className="rfpm-step-io" title={`输出：${step.outputs.map((o) => o.name).join('、')}`}>
            <span className="rfpm-io-tag is-out">出</span>
            <span className="rfpm-io-text">{formatObjPreview(step.outputs)}</span>
          </div>
        )}
        {!hasIO && <div className="rfpm-step-io is-empty">无显式输入/输出</div>}
      </div>

      {rules.length > 0 && (
        <div className="rfpm-step-rules" title={rules.map((r) => r.name).join('\n')}>
          <div className="rfpm-step-rule-head">业务规则 ({rules.length})</div>
          {rules.slice(0, 2).map((r) => (
            <div key={r.id} className="rfpm-step-rule-item" title={r.name}>
              · {r.name}
            </div>
          ))}
          {rules.length > 2 && <div className="rfpm-step-rule-more">+{rules.length - 2} 条规则</div>}
        </div>
      )}

      {handoffs.length > 0 && (
        <div className="rfpm-card-handoffs nodrag nopan">
          {handoffs.map((h, i) => (
            <button
              key={`${h.target_model_id}-${i}`}
              type="button"
              className="rfpm-handoff-chip nodrag nopan"
              title={`跳转至下游流程：${h.target_name}`}
              onClick={(e) => {
                e.stopPropagation()
                onOpenProcess(h.target_model_id)
              }}
            >
              → {h.target_name}
            </button>
          ))}
        </div>
      )}
      <Handle id="out" type="source" position={Position.Right} className="rfpm-handle" />
    </div>
  )
}

type LaneNodeData = { label: string; color?: string; alt?: boolean }
type LaneFlowNode = Node<LaneNodeData, 'lane'>

function LaneBand({ data }: NodeProps<LaneFlowNode>) {
  return (
    <div className={`rfpm-lane-band${data.alt ? ' is-alt' : ''}`}>
      <div className="rfpm-lane-label">
        {data.color && <span className="rfpm-lane-dot" style={{ background: data.color }} />}
        <span>{data.label}</span>
      </div>
    </div>
  )
}

type ObjectNodeData = {
  obj: CatalogObject
  group: string
  color: string
  dim?: boolean
}
type ObjectFlowNode = Node<ObjectNodeData, 'obj'>

function ObjectCard({ data, selected }: NodeProps<ObjectFlowNode>) {
  const { obj, group, color, dim } = data
  return (
    <div
      className={`rfpm-card${selected ? ' is-selected' : ''}`}
      style={{ borderColor: color, opacity: dim ? 0.22 : 1 }}
    >
      <Handle id="in" type="target" position={Position.Top} className="rfpm-handle" />
      <div className="rfpm-card-head" style={{ background: color }}>
        <span className="rfpm-card-head-left">{group}</span>
        <span className="rfpm-card-pill">{obj.fields.length} 字段</span>
      </div>
      <div className="rfpm-card-body">
        <div className="rfpm-card-title" title={obj.name}>
          {obj.name}
        </div>
        <div className="rfpm-card-meta">
          <span className="rfpm-card-tag">{obj.primary_table || '语义对象'}</span>
          <span>
            {obj.producers.length}产 · {obj.consumers.length}用
          </span>
        </div>
      </div>
      <Handle id="out" type="source" position={Position.Bottom} className="rfpm-handle" />
    </div>
  )
}

// ---------- AutoOnto-style Lane Edge ----------

type SmartEdgeData = {
  label?: string
  color: string
  dashed?: boolean
  dim?: boolean
  showLabel?: boolean
  lane?: { x: number; labelY: number }
  detourGap?: number
  labelOffset?: { dx: number; dy: number }
  variant?: 'forward' | 'return' | 'up' | 'down'
}
type SmartEdge = Edge<SmartEdgeData, 'smart'>

function lanePath(sx: number, sy: number, tx: number, ty: number, x: number): string {
  const dir = ty > sy ? 1 : -1
  const r = Math.min(10, Math.abs(ty - sy) / 2, Math.max(2, x - sx), Math.max(2, x - tx))
  return (
    `M${sx},${sy} L${x - r},${sy} Q${x},${sy} ${x},${sy + r * dir} ` +
    `L${x},${ty - r * dir} Q${x},${ty} ${x - r},${ty} L${tx},${ty}`
  )
}

function detourPath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  corridorY: number
): [string, number, number] {
  const dx = tx - sx
  if (Math.abs(dx) < 4) {
    return [`M${sx},${sy} L${tx},${ty}`, (sx + tx) / 2, (sy + ty) / 2]
  }
  const dirX = dx > 0 ? 1 : -1
  const dy1 = corridorY - sy
  const dy2 = ty - corridorY
  const dirY1 = dy1 >= 0 ? 1 : -1
  const dirY2 = dy2 >= 0 ? 1 : -1
  const r1 = Math.min(10, Math.abs(dy1), Math.abs(dx) / 2)
  const r2 = Math.min(10, Math.abs(dy2), Math.abs(dx) / 2)
  const path =
    `M${sx},${sy} ` +
    `L${sx},${corridorY - r1 * dirY1} ` +
    `Q${sx},${corridorY} ${sx + r1 * dirX},${corridorY} ` +
    `L${tx - r2 * dirX},${corridorY} ` +
    `Q${tx},${corridorY} ${tx},${corridorY + r2 * dirY2} ` +
    `L${tx},${ty}`
  return [path, (sx + tx) / 2, corridorY]
}

function SmartFlowEdge(props: EdgeProps<SmartEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, markerEnd } = props
  const lane = data?.lane
  const liveDetourY =
    data?.detourGap !== undefined
      ? data.detourGap < 0
        ? Math.min(sourceY, targetY) + data.detourGap
        : Math.max(sourceY, targetY) + data.detourGap
      : undefined
  const [path, defaultLX, defaultLY] =
    liveDetourY !== undefined
      ? detourPath(sourceX, sourceY, targetX, targetY, liveDetourY)
      : lane
        ? [lanePath(sourceX, sourceY, targetX, targetY, lane.x), lane.x, lane.labelY]
        : getSmoothStepPath({
            sourceX,
            sourceY,
            sourcePosition,
            targetX,
            targetY,
            targetPosition,
            borderRadius: 12,
          })

  const labelX = defaultLX + (data?.labelOffset?.dx ?? 0)
  const labelY = defaultLY + (data?.labelOffset?.dy ?? 0)
  const color = data?.color || '#64748b'
  const isDim = Boolean(data?.dim)
  const showLabel = Boolean(data?.label && (data?.showLabel || selected))
  const variantClass = data?.variant ? ` is-${data.variant}` : ''

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected ? 2.8 : isDim ? 1.2 : 1.8,
          strokeDasharray: data?.dashed ? '6 4' : undefined,
          opacity: isDim ? 0.16 : 1,
        }}
      />
      {showLabel && (
        <EdgeLabelRenderer>
          <div
            className={`rfpm-edge-label${variantClass}${selected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}`}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              borderColor: selected ? color : undefined,
            }}
            title={data?.label}
          >
            {data?.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = {
  terminal: TerminalCard,
  portal: PortalCard,
  process: ProcessCard,
  step: StepCard,
  lane: LaneBand,
  obj: ObjectCard,
}
const edgeTypes = { smart: SmartFlowEdge }

// ---------- Dagre + Side-Lane Layout Helpers ----------

function layoutDagreTB(
  nodes: { id: string; width: number; height: number }[],
  pairs: [string, string][],
  nodesep = 60,
  ranksep = 74
) {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'TB', nodesep, ranksep, marginx: 24, marginy: 24 })
  g.setDefaultEdgeLabel(() => ({}))
  const sizeMap = new Map<string, { w: number; h: number }>()
  nodes.forEach((n) => {
    g.setNode(n.id, { width: n.width, height: n.height })
    sizeMap.set(n.id, { w: n.width, h: n.height })
  })
  pairs.forEach(([s, t]) => {
    if (g.hasNode(s) && g.hasNode(t) && s !== t) g.setEdge(s, t)
  })
  dagre.layout(g)
  return (id: string) => {
    const p = g.node(id)
    const sz = sizeMap.get(id) || { w: 200, h: 80 }
    return { x: (p?.x ?? 0) - sz.w / 2, y: (p?.y ?? 0) - sz.h / 2 }
  }
}

function computeSideLanes(
  ids: string[],
  pos: (id: string) => { x: number; y: number },
  pairs: [string, string][],
  w: number,
  h: number
) {
  const ys = [...new Set(ids.map((id) => Math.round(pos(id).y)))].sort((a, b) => a - b)
  const rank = (id: string) => ys.indexOf(Math.round(pos(id).y))
  const lanes = new Map<string, number>()
  pairs.forEach(([s, t]) => {
    const d = rank(s) - rank(t)
    if (Math.abs(d) > 1 || d > 0) {
      const k = `${s}|${t}`
      if (!lanes.has(k)) lanes.set(k, lanes.size)
    }
  })
  const baseX = (ids.length ? Math.max(...ids.map((id) => pos(id).x)) : 0) + w + 44
  const items = [...lanes.entries()]
    .map(([key, i]) => {
      const [s, t] = key.split('|')
      const a = pos(s).y + h / 2
      const b = pos(t).y + h / 2
      return {
        key,
        x: baseX + i * 26,
        y: (a + b) / 2,
        lo: Math.min(a, b) + 12,
        hi: Math.max(a, b) - 12,
      }
    })
    .sort((p, q) => p.y - q.y || p.x - q.x)

  items.forEach((it, k) => {
    for (let j = 0; j < k; j++) {
      const o = items[j]
      if (Math.abs(it.x - o.x) >= 145 || Math.abs(it.y - o.y) >= 30) continue
      it.y = Math.min(it.hi, o.y + 30)
      if (Math.abs(it.y - o.y) < 30) it.y = Math.max(it.lo, o.y - 30)
    }
  })
  return new Map(items.map((it) => [it.key, { x: it.x, labelY: it.y }]))
}

// ---------- Inner Canvas with ReactFlow hooks ----------

interface CanvasStageProps {
  catalog: CatalogData
  mode: ViewMode
  selectedProcessId: string | null
  selectedHandoffIdx: number | null
  selectedStepCode: string | null
  selectedObjectId: string | null
  highlightedStepCodes: string[]
  showEdgeLabels: boolean
  isZen: boolean
  inspectorOpen: boolean
  rightTab: RightTab
  drawerOpen: boolean
  overlayEvidence: ProjectSemanticEvidence | null
  onSelectProcess: (pid: string | null) => void
  onOpenProcessFlow: (pid: string) => void
  onSelectHandoff: (idx: number | null) => void
  onSelectStep: (code: string | null) => void
  onSelectObject: (oid: string | null) => void
  onClearHighlight: () => void
  onCloseInspector: () => void
  onToggleEdgeLabels: () => void
  onToggleInspector: () => void
  onToggleLedger: () => void
  onToggleDrawer: () => void
  onToggleZen: () => void
}

function CanvasStage(props: CanvasStageProps) {
  const {
    catalog,
    mode,
    selectedProcessId,
    selectedHandoffIdx,
    selectedStepCode,
    selectedObjectId,
    highlightedStepCodes,
    showEdgeLabels,
    isZen,
    inspectorOpen,
    rightTab,
    drawerOpen,
    overlayEvidence,
    onSelectProcess,
    onOpenProcessFlow,
    onSelectHandoff,
    onSelectStep,
    onSelectObject,
    onClearHighlight,
    onCloseInspector,
    onToggleEdgeLabels,
    onToggleInspector,
    onToggleLedger,
    onToggleDrawer,
    onToggleZen,
  } = props

  const rf = useReactFlow()
  const wrapRef = useRef<HTMLDivElement>(null)

  const rulesById = useMemo(
    () => new Map<string, CatalogRule>(catalog.rules.map((r) => [r.id, r])),
    [catalog.rules]
  )

  const activeProcess = useMemo(
    () => catalog.processes.find((p) => p.id === selectedProcessId) || catalog.processes[0] || null,
    [catalog.processes, selectedProcessId]
  )

  const { nodes, edges } = useMemo<{ nodes: Node[]; edges: Edge[] }>(() => {
    // 1) 流程交互网络（含全局开始/结束端点 + 上下游方向区分高亮）
    if (mode === 'network') {
      const W = 220
      const H = 92
      const TERM_W = 140
      const TERM_H = 40
      const START_ID = '__net_start__'
      const END_ID = '__net_end__'

      const entryProcs = catalog.processes.filter((p) => p.incoming_count === 0)
      const effectiveEntries = entryProcs.length ? entryProcs : catalog.processes.slice(0, 1)
      const exitProcs = catalog.processes.filter(
        (p) => p.outgoing_count === 0 || /关闭|决算/.test(p.name)
      )
      const effectiveExits = exitProcs.length ? exitProcs : catalog.processes.slice(-1)

      const layoutNodes = [
        { id: START_ID, width: TERM_W, height: TERM_H },
        ...catalog.processes.map((p) => ({ id: p.id, width: W, height: H })),
        { id: END_ID, width: TERM_W, height: TERM_H },
      ]
      const handoffPairs = catalog.handoffs.map(
        (h) => [h.source_model_id, h.target_model_id] as [string, string]
      )
      const allPairs: [string, string][] = [
        ...effectiveEntries.map((p) => [START_ID, p.id] as [string, string]),
        ...handoffPairs,
        ...effectiveExits.map((p) => [p.id, END_ID] as [string, string]),
      ]
      const pos = layoutDagreTB(layoutNodes, allPairs, 56, 74)
      const procIds = catalog.processes.map((p) => p.id)
      const routes = computeSideLanes(procIds, pos, handoffPairs, W, H)

      const focusNodes = new Set<string>()
      const focusEdges = new Set<string>()
      const upSet = new Set<string>()
      const downSet = new Set<string>()
      let hasFocus = false

      if (selectedProcessId) {
        hasFocus = true
        focusNodes.add(selectedProcessId)
        if (effectiveEntries.some((p) => p.id === selectedProcessId)) {
          focusNodes.add(START_ID)
          focusEdges.add(`start-${selectedProcessId}`)
        }
        if (effectiveExits.some((p) => p.id === selectedProcessId)) {
          focusNodes.add(END_ID)
          focusEdges.add(`end-${selectedProcessId}`)
        }
        catalog.handoffs.forEach((h, idx) => {
          if (h.target_model_id === selectedProcessId) {
            focusEdges.add(`h-${idx}`)
            focusNodes.add(h.source_model_id)
            upSet.add(h.source_model_id)
          }
          if (h.source_model_id === selectedProcessId) {
            focusEdges.add(`h-${idx}`)
            focusNodes.add(h.target_model_id)
            downSet.add(h.target_model_id)
          }
        })
      } else if (selectedHandoffIdx !== null && catalog.handoffs[selectedHandoffIdx]) {
        hasFocus = true
        const h = catalog.handoffs[selectedHandoffIdx]
        focusEdges.add(`h-${selectedHandoffIdx}`)
        focusNodes.add(h.source_model_id)
        focusNodes.add(h.target_model_id)
        upSet.add(h.source_model_id)
        downSet.add(h.target_model_id)
      }

      const termNodes: TerminalFlowNode[] = [
        {
          id: START_ID,
          type: 'terminal',
          position: pos(START_ID),
          style: { width: TERM_W, height: TERM_H },
          selectable: false,
          data: {
            kind: 'start',
            label: '开始 · 业务起点',
            orientation: 'TB',
            dim: hasFocus && !focusNodes.has(START_ID),
          },
        },
        {
          id: END_ID,
          type: 'terminal',
          position: pos(END_ID),
          style: { width: TERM_W, height: TERM_H },
          selectable: false,
          data: {
            kind: 'end',
            label: '结束 · 归档关闭',
            orientation: 'TB',
            dim: hasFocus && !focusNodes.has(END_ID),
          },
        },
      ]

      const procNodes: ProcessFlowNode[] = catalog.processes.map((proc, index) => {
        const isUp = upSet.has(proc.id)
        const isDown = downSet.has(proc.id)
        const relation: ProcessNodeData['relation'] =
          proc.id === selectedProcessId ? null : isUp && isDown ? 'both' : isUp ? 'up' : isDown ? 'down' : null
        return {
          id: proc.id,
          type: 'process',
          position: pos(proc.id),
          style: { width: W, height: H },
          selected: proc.id === selectedProcessId,
          data: {
            index,
            proc,
            color: PROCESS_COLORS[index % PROCESS_COLORS.length],
            relation,
            dim: hasFocus && !focusNodes.has(proc.id),
          },
        }
      })

      const startEdges: SmartEdge[] = effectiveEntries.map((p) => {
        const eid = `start-${p.id}`
        const isDim = hasFocus && !focusEdges.has(eid)
        return {
          id: eid,
          source: START_ID,
          target: p.id,
          sourceHandle: 'out',
          targetHandle: 'in',
          type: 'smart',
          markerEnd: { type: MarkerType.ArrowClosed, color: '#059669', width: 16, height: 16 },
          data: { label: '项目启动', color: '#059669', dim: isDim, showLabel: showEdgeLabels },
        }
      })

      const endEdges: SmartEdge[] = effectiveExits.map((p) => {
        const eid = `end-${p.id}`
        const isDim = hasFocus && !focusEdges.has(eid)
        return {
          id: eid,
          source: p.id,
          target: END_ID,
          sourceHandle: 'out',
          targetHandle: 'in',
          type: 'smart',
          markerEnd: { type: MarkerType.ArrowClosed, color: '#334155', width: 16, height: 16 },
          data: { label: '结项关闭', color: '#334155', dim: isDim, showLabel: showEdgeLabels },
        }
      })

      const handoffEdges: SmartEdge[] = catalog.handoffs.map((h, idx) => {
        const eid = `h-${idx}`
        const lane = routes.get(`${h.source_model_id}|${h.target_model_id}`)
        const isSel = selectedHandoffIdx === idx
        const isDim = hasFocus && !focusEdges.has(eid)
        // When a process is focused, color incoming edges emerald (上游) & outgoing edges violet (下游)
        let color = h.bound ? (h.required ? '#2563eb' : '#0d9488') : '#94a3b8'
        if (selectedProcessId && !isDim) {
          if (h.target_model_id === selectedProcessId) color = '#059669'
          else if (h.source_model_id === selectedProcessId) color = '#7c3aed'
        }
        const payloadText = (h.payload || []).slice(0, 2).join('、')
        return {
          id: eid,
          source: h.source_model_id,
          target: h.target_model_id,
          sourceHandle: lane ? 'back-out' : 'out',
          targetHandle: lane ? 'back-in' : 'in',
          type: 'smart',
          selected: isSel,
          animated: Boolean(selectedProcessId && !isDim),
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
          data: {
            label: payloadText || h.kind,
            color,
            dashed: !h.bound,
            dim: isDim,
            showLabel: showEdgeLabels || (hasFocus && !isDim),
            lane,
          },
        }
      })

      return {
        nodes: [...termNodes, ...procNodes],
        edges: [...startEdges, ...handoffEdges, ...endEdges],
      }
    }

    // 2) 单流程泳道图（上游流程门户 → 开始 → 角色泳道活动 → 结束 → 下游流程门户）
    if (mode === 'flow' && activeProcess) {
      const LANE_LABEL_W = 128
      const PORTAL_W = 216
      const PORTAL_H = 82
      const PORTAL_GAP = 16
      const TERM_W = 54
      const TERM_H = 54
      const NODE_W = 248
      const COL_GAP = 148
      const ROW_GAP = 0
      const STACK_GAP = 28
      const LANE_PAD_Y = 38
      const PORTAL_GAP_X = 188
      const START_GAP = 72
      const END_GAP = 72
      const PAD_TOP = 24

      const incomingHandoffs = catalog.handoffs.filter((h) => h.target_model_id === activeProcess.id)
      const outgoingHandoffs = catalog.handoffs.filter((h) => h.source_model_id === activeProcess.id)

      // Deduplicate upstream/downstream portal cards by peer process
      const upstreamByProc = new Map<string, CatalogHandoff[]>()
      incomingHandoffs.forEach((h) => {
        const list = upstreamByProc.get(h.source_model_id) || []
        list.push(h)
        upstreamByProc.set(h.source_model_id, list)
      })
      const downstreamByProc = new Map<string, CatalogHandoff[]>()
      outgoingHandoffs.forEach((h) => {
        const list = downstreamByProc.get(h.target_model_id) || []
        list.push(h)
        downstreamByProc.set(h.target_model_id, list)
      })

      // Map outgoing target_model_id -> triggering activity code(s) from external_handoffs
      const handoffsByCode = new Map<string, { target_model_id: string; target_name: string }[]>()
      const activityByTargetProc = new Map<string, string[]>()
      for (const h of activeProcess.external_handoffs || []) {
        if (!h.activity) continue
        if (!handoffsByCode.has(h.activity)) handoffsByCode.set(h.activity, [])
        handoffsByCode.get(h.activity)!.push({
          target_model_id: h.target_model_id,
          target_name: h.target_name,
        })
        const acts = activityByTargetProc.get(h.target_model_id) || []
        if (!acts.includes(h.activity)) acts.push(h.activity)
        activityByTargetProc.set(h.target_model_id, acts)
      }

      // Compute forward entry steps (indegree === 0) and exit steps (outdegree === 0)
      const fwdRoutes = activeProcess.routes.filter((r) => r.kind !== 'return' && r.kind !== 'withdraw')
      const indeg = new Map<string, number>()
      const outdeg = new Map<string, number>()
      activeProcess.nodes.forEach((n) => {
        indeg.set(n.code, 0)
        outdeg.set(n.code, 0)
      })
      fwdRoutes.forEach((r) => {
        if (indeg.has(r.target)) indeg.set(r.target, (indeg.get(r.target) || 0) + 1)
        if (outdeg.has(r.source)) outdeg.set(r.source, (outdeg.get(r.source) || 0) + 1)
      })
      const entryCodes = activeProcess.nodes.filter((n) => (indeg.get(n.code) || 0) === 0).map((n) => n.code)
      const exitCodes = activeProcess.nodes.filter((n) => (outdeg.get(n.code) || 0) === 0).map((n) => n.code)
      const effectiveEntries = entryCodes.length ? entryCodes : activeProcess.nodes.slice(0, 1).map((n) => n.code)
      const effectiveExits = exitCodes.length ? exitCodes : activeProcess.nodes.slice(-1).map((n) => n.code)

      const cellNodes = new Map<string, CatalogStep[]>()
      for (const step of activeProcess.nodes) {
        const key = `${step.lane_index}:${step.col_index}`
        if (!cellNodes.has(key)) cellNodes.set(key, [])
        cellNodes.get(key)!.push(step)
      }

      const runtimeByCode = new Map<
        string,
        { stage?: GraphStageState; alertCount: number; overrun: number; gapCount: number; maxOverdueDays: number }
      >()
      if (overlayEvidence) {
        for (const st of overlayEvidence.stage_states || []) {
          if (!st.activity_code) continue
          const cur = runtimeByCode.get(st.activity_code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0,
          }
          cur.stage = st
          if (st.alert_count && st.alert_count > cur.alertCount) cur.alertCount = st.alert_count
          runtimeByCode.set(st.activity_code, cur)
        }
        for (const ab of overlayEvidence.abnormal_stages || []) {
          if (!ab.activity_code) continue
          const cur = runtimeByCode.get(ab.activity_code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0,
          }
          if (!cur.stage) {
            cur.stage = {
              activity_code: ab.activity_code,
              state: ab.state || '',
              status: ab.status || '',
              color: ab.color || 'orange',
              missing_count: Number(ab.missing_count || 0),
              inversion_count: Number(ab.inversion_count || 0),
              alert_count: (ab.triggered_alerts || []).length,
            }
          }
          runtimeByCode.set(ab.activity_code, cur)
        }
        for (const al of overlayEvidence.rule_alerts || []) {
          const code = al.activity_code || ''
          if (!code) continue
          const cur = runtimeByCode.get(code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0,
          }
          cur.alertCount += 1
          runtimeByCode.set(code, cur)
        }
        for (const c of overlayEvidence.cost_attributions || []) {
          const code = c.activity_code || ''
          if (!code || !c.is_overrun || (c.variance || 0) <= 0) continue
          const cur = runtimeByCode.get(code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0,
          }
          cur.overrun += Number(c.variance || 0)
          runtimeByCode.set(code, cur)
        }
        for (const gp of overlayEvidence.field_gaps || []) {
          const code = gp.activity_code || ''
          if (!code) continue
          const cur = runtimeByCode.get(code) || {
            alertCount: 0,
            overrun: 0,
            gapCount: 0,
            maxOverdueDays: 0,
          }
          cur.gapCount += 1
          if (gp.is_overdue && gp.overdue_days > cur.maxOverdueDays) {
            cur.maxOverdueDays = gp.overdue_days
          }
          runtimeByCode.set(code, cur)
        }
      }

      const cellStackHeight = (list: CatalogStep[]) =>
        list.reduce(
          (sum, n, idx) => {
            const rt = runtimeByCode.get(n.code)
            const hasRt = Boolean(
              rt && (rt.stage || rt.alertCount > 0 || rt.overrun > 0 || rt.gapCount > 0 || rt.maxOverdueDays > 0)
            )
            return (
              sum +
              estimateStepHeight(n, handoffsByCode.get(n.code)?.length || 0, n.rule_ids.length, hasRt) +
              (idx > 0 ? STACK_GAP : 0)
            )
          },
          0
        )

      const laneHeights = activeProcess.lanes.map((_r, rowIdx) => {
        let maxH = 108
        for (let col = 0; col < activeProcess.column_count; col++) {
          const list = cellNodes.get(`${rowIdx}:${col}`) || []
          if (!list.length) continue
          const total = cellStackHeight(list)
          if (total > maxH) maxH = total
        }
        return maxH + LANE_PAD_Y * 2
      })

      const hasUpstream = upstreamByProc.size > 0
      const UP_X = 20
      const LANE_X = hasUpstream ? UP_X + PORTAL_W + PORTAL_GAP_X : 20
      const START_X = LANE_X + LANE_LABEL_W + 28
      const STEPS_X = START_X + TERM_W + START_GAP
      const STEPS_W =
        activeProcess.column_count * NODE_W + Math.max(0, activeProcess.column_count - 1) * COL_GAP
      const END_X = STEPS_X + STEPS_W + END_GAP
      const LANE_W = END_X + TERM_W + 28 - LANE_X
      const DOWN_X = LANE_X + LANE_W + PORTAL_GAP_X

      const laneTops: number[] = []
      let cursorY = PAD_TOP
      const laneNodes: LaneFlowNode[] = activeProcess.lanes.map((role, idx) => {
        const top = cursorY
        laneTops.push(top)
        const h = laneHeights[idx]
        cursorY += h + ROW_GAP
        return {
          id: `lane-${idx}`,
          type: 'lane',
          position: { x: LANE_X, y: top },
          style: { width: LANE_W, height: h, zIndex: -1 },
          selectable: false,
          draggable: false,
          focusable: false,
          data: { label: role, color: ROLE_COLORS[idx % ROLE_COLORS.length], alt: idx % 2 === 1 },
        }
      })

      const totalFlowHeight = Math.max(120, cursorY - ROW_GAP - PAD_TOP)
      const midY = PAD_TOP + totalFlowHeight / 2

      const focusSteps = new Set<string>()
      const focusEdges = new Set<string>()
      const hasHighlight = highlightedStepCodes.length > 0 && !selectedStepCode
      const hasFocus = Boolean(selectedStepCode) || hasHighlight
      if (selectedStepCode) {
        focusSteps.add(selectedStepCode)
        activeProcess.routes.forEach((r, idx) => {
          if (r.source === selectedStepCode || r.target === selectedStepCode) {
            focusEdges.add(`r-${idx}`)
            focusSteps.add(r.source)
            focusSteps.add(r.target)
          }
        })
      } else if (hasHighlight) {
        highlightedStepCodes.forEach((c) => focusSteps.add(c))
        activeProcess.routes.forEach((r, idx) => {
          if (focusSteps.has(r.source) && focusSteps.has(r.target)) {
            focusEdges.add(`r-${idx}`)
          } else if (
            highlightedStepCodes.length === 1 &&
            (focusSteps.has(r.source) || focusSteps.has(r.target))
          ) {
            focusEdges.add(`r-${idx}`)
            focusSteps.add(r.source)
            focusSteps.add(r.target)
          }
        })
      }

      type StepRect = { x: number; y: number; w: number; h: number; col: number; row: number }
      const stepRects = new Map<string, StepRect>()
      const stepNodes: StepFlowNode[] = []
      const stepCenterY = new Map<string, number>()
      for (let rowIdx = 0; rowIdx < activeProcess.lanes.length; rowIdx++) {
        for (let colIdx = 0; colIdx < activeProcess.column_count; colIdx++) {
          const list = cellNodes.get(`${rowIdx}:${colIdx}`) || []
          if (!list.length) continue
          const stackH = cellStackHeight(list)
          let y = laneTops[rowIdx] + (laneHeights[rowIdx] - stackH) / 2
          const x = STEPS_X + colIdx * (NODE_W + COL_GAP)
          for (const step of list) {
            const hs = handoffsByCode.get(step.code) || []
            const rt = runtimeByCode.get(step.code)
            const hasRt = Boolean(
              rt && (rt.stage || rt.alertCount > 0 || rt.overrun > 0 || rt.gapCount > 0 || rt.maxOverdueDays > 0)
            )
            const stepRules = step.rule_ids
              .map((rid) => rulesById.get(rid))
              .filter((r): r is CatalogRule => Boolean(r))
              .map((r) => ({ id: r.id, name: r.name, executable: r.executable }))
            const h = estimateStepHeight(step, hs.length, stepRules.length, hasRt)
            stepCenterY.set(step.code, y + h / 2)
            stepRects.set(step.code, { x, y, w: NODE_W, h, col: colIdx, row: rowIdx })
            stepNodes.push({
              id: step.code,
              type: 'step',
              position: { x, y },
              style: { width: NODE_W, minHeight: h },
              selected: step.code === selectedStepCode || (hasHighlight && highlightedStepCodes.includes(step.code)),
              data: {
                step,
                color: ROLE_COLORS[rowIdx % ROLE_COLORS.length],
                rules: stepRules,
                handoffs: hs,
                onOpenProcess: onOpenProcessFlow,
                dim: hasFocus && !focusSteps.has(step.code),
                runtimeStage: rt?.stage,
                runtimeAlertCount: rt?.alertCount,
                runtimeOverrunAmount: rt?.overrun,
                runtimeGapCount: rt?.gapCount,
                runtimeOverdueDays: rt?.maxOverdueDays,
              },
            })
            y += h + STACK_GAP
          }
        }
      }

      const avgY = (codes: string[]) => {
        const ys = codes.map((c) => stepCenterY.get(c)).filter((v): v is number => v !== undefined)
        return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : midY
      }
      const startY = avgY(effectiveEntries) - TERM_H / 2
      const endY = avgY(effectiveExits) - TERM_H / 2

      const START_ID = '__flow_start__'
      const END_ID = '__flow_end__'
      const termNodes: TerminalFlowNode[] = [
        {
          id: START_ID,
          type: 'terminal',
          position: { x: START_X, y: startY },
          style: { width: TERM_W, height: TERM_H },
          selectable: false,
          data: { kind: 'start', label: '开始', orientation: 'LR', dim: hasFocus && !effectiveEntries.includes(selectedStepCode || '') },
        },
        {
          id: END_ID,
          type: 'terminal',
          position: { x: END_X, y: endY },
          style: { width: TERM_W, height: TERM_H },
          selectable: false,
          data: { kind: 'end', label: '结束', orientation: 'LR', dim: hasFocus && !effectiveExits.includes(selectedStepCode || '') },
        },
      ]

      // Upstream portal cards (left of Start)
      const upEntries = [...upstreamByProc.entries()]
      const upBlockH = upEntries.length * PORTAL_H + Math.max(0, upEntries.length - 1) * PORTAL_GAP
      const upStartY = Math.max(PAD_TOP, midY - upBlockH / 2)
      const upPortals: PortalFlowNode[] = upEntries.map(([pid, hs], idx) => {
        const payloads = [...new Set(hs.flatMap((h) => h.payload || []))].slice(0, 2).join('、')
        const isBound = hs.some((h) => h.bound)
        const isReq = hs.some((h) => h.required)
        return {
          id: `up-${pid}`,
          type: 'portal',
          position: { x: UP_X, y: upStartY + idx * (PORTAL_H + PORTAL_GAP) },
          style: { width: PORTAL_W, height: PORTAL_H },
          selectable: false,
          data: {
            direction: 'up',
            processId: pid,
            processName: hs[0].source_name,
            subtitle: payloads ? `输入：${payloads}` : hs[0].condition || '触发本流程',
            boundLabel: isBound ? (isReq ? '强制卡控' : '已绑定') : '数据流',
            onOpenProcess: onOpenProcessFlow,
            dim: hasFocus,
          },
        }
      })

      // Downstream portal cards (right of End)
      const downEntries = [...downstreamByProc.entries()]
      const downBlockH = downEntries.length * PORTAL_H + Math.max(0, downEntries.length - 1) * PORTAL_GAP
      const downStartY = Math.max(PAD_TOP, midY - downBlockH / 2)
      const downPortals: PortalFlowNode[] = downEntries.map(([pid, hs], idx) => {
        const payloads = [...new Set(hs.flatMap((h) => h.payload || []))].slice(0, 2).join('、')
        const isBound = hs.some((h) => h.bound)
        const isReq = hs.some((h) => h.required)
        const srcActs = activityByTargetProc.get(pid) || []
        const touchedByFocus = Boolean(selectedStepCode && srcActs.includes(selectedStepCode))
        return {
          id: `down-${pid}`,
          type: 'portal',
          position: { x: DOWN_X, y: downStartY + idx * (PORTAL_H + PORTAL_GAP) },
          style: { width: PORTAL_W, height: PORTAL_H },
          selectable: false,
          data: {
            direction: 'down',
            processId: pid,
            processName: hs[0].target_name,
            subtitle: payloads ? `交付：${payloads}` : hs[0].condition || '流转至下游',
            boundLabel: isBound ? (isReq ? '强制卡控' : '已绑定') : '数据流',
            onOpenProcess: onOpenProcessFlow,
            dim: hasFocus && !touchedByFocus,
          },
        }
      })

      // Edges: Upstream -> Start, Start -> Entries, Internal Routes, Exits -> End, Trigger/End -> Downstream
      const upEdges: SmartEdge[] = upEntries.map(([pid, hs]) => {
        const payloads = [...new Set(hs.flatMap((h) => h.payload || []))].slice(0, 2).join('、')
        return {
          id: `e-up-${pid}`,
          source: `up-${pid}`,
          target: START_ID,
          sourceHandle: 'out',
          targetHandle: 'in',
          type: 'smart',
          markerEnd: { type: MarkerType.ArrowClosed, color: '#059669', width: 15, height: 15 },
          data: {
            label: payloads || '',
            color: '#059669',
            dashed: true,
            dim: hasFocus,
            showLabel: Boolean(payloads && showEdgeLabels),
            variant: 'up',
          },
        }
      })

      const startEdges: SmartEdge[] = effectiveEntries.map((code) => ({
        id: `e-start-${code}`,
        source: START_ID,
        target: code,
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'smart',
        markerEnd: { type: MarkerType.ArrowClosed, color: '#059669', width: 15, height: 15 },
        data: {
          color: '#059669',
          dim: hasFocus && !focusSteps.has(code),
        },
      }))

      // Smart edge routing; keep every edge label centered directly on its live edge line
      const usedTopCorridors: { minX: number; maxX: number; y: number }[] = []
      const usedBottomCorridors: { minX: number; maxX: number; y: number }[] = []

      const routeEdges: SmartEdge[] = activeProcess.routes.map((r, idx) => {
        const eid = `r-${idx}`
        const isReturn = r.kind === 'return' || r.kind === 'withdraw'
        const color = isReturn ? '#d97706' : '#2563eb'
        const isDim = hasFocus && !focusEdges.has(eid)
        const shouldShowLabel = Boolean(r.condition && (showEdgeLabels || (hasFocus && !isDim)))

        const src = stepRects.get(r.source)
        const tgt = stepRects.get(r.target)
        let sourceHandle = 'out'
        let targetHandle = 'in'
        let detourGap: number | undefined

        if (src && tgt) {
          const srcCx = src.x + src.w / 2
          const tgtCx = tgt.x + tgt.w / 2
          const minX = Math.min(srcCx, tgtCx)
          const maxX = Math.max(srcCx, tgtCx)

          if (isReturn || tgt.col < src.col) {
            sourceHandle = 'top-out'
            targetHandle = 'top-in'
            let corridorY = Math.min(src.y, tgt.y) - 24
            while (
              usedTopCorridors.some(
                (c) => c.maxX >= minX - 20 && c.minX <= maxX + 20 && Math.abs(c.y - corridorY) < 24
              )
            ) {
              corridorY -= 26
            }
            usedTopCorridors.push({ minX, maxX, y: corridorY })
            detourGap = corridorY - Math.min(src.y, tgt.y)
          } else if (tgt.col === src.col) {
            if (tgt.y >= src.y) {
              sourceHandle = 'bottom-out'
              targetHandle = 'top-in'
            } else {
              sourceHandle = 'top-out'
              targetHandle = 'bottom-in'
            }
          } else {
            let hasIntermediate = false
            if (tgt.col - src.col > 1 && tgt.row === src.row) {
              for (let c = src.col + 1; c < tgt.col; c++) {
                if ((cellNodes.get(`${src.row}:${c}`)?.length || 0) > 0) {
                  hasIntermediate = true
                  break
                }
              }
            }
            if (hasIntermediate) {
              sourceHandle = 'bottom-out'
              targetHandle = 'bottom-in'
              let maxBottom = Math.max(src.y + src.h, tgt.y + tgt.h)
              for (let c = src.col + 1; c < tgt.col; c++) {
                for (const midStep of cellNodes.get(`${src.row}:${c}`) || []) {
                  const mr = stepRects.get(midStep.code)
                  if (mr && mr.y + mr.h > maxBottom) maxBottom = mr.y + mr.h
                }
              }
              let corridorY = maxBottom + 24
              while (
                usedBottomCorridors.some(
                  (c) => c.maxX >= minX - 20 && c.minX <= maxX + 20 && Math.abs(c.y - corridorY) < 24
                )
              ) {
                corridorY += 26
              }
              usedBottomCorridors.push({ minX, maxX, y: corridorY })
              detourGap = corridorY - Math.max(src.y + src.h, tgt.y + tgt.h)
            } else {
              sourceHandle = 'out'
              targetHandle = 'in'
            }
          }
        }

        return {
          id: eid,
          source: r.source,
          target: r.target,
          sourceHandle,
          targetHandle,
          type: 'smart',
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
          data: {
            label: r.condition || '',
            color,
            dashed: isReturn,
            dim: isDim,
            showLabel: shouldShowLabel,
            detourGap,
            variant: isReturn ? 'return' : 'forward',
          },
        }
      })

      const endEdges: SmartEdge[] = effectiveExits.map((code) => ({
        id: `e-end-${code}`,
        source: code,
        target: END_ID,
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'smart',
        markerEnd: { type: MarkerType.ArrowClosed, color: '#334155', width: 15, height: 15 },
        data: {
          color: '#334155',
          dim: hasFocus && !focusSteps.has(code),
        },
      }))

      const downEdges: SmartEdge[] = downEntries.map(([pid, hs]) => {
        const payloads = [...new Set(hs.flatMap((h) => h.payload || []))].slice(0, 2).join('、')
        const srcActs = activityByTargetProc.get(pid) || []
        const touchedByFocus = Boolean(selectedStepCode && srcActs.includes(selectedStepCode))
        return {
          id: `e-down-${pid}`,
          source: END_ID,
          target: `down-${pid}`,
          sourceHandle: 'out',
          targetHandle: 'in',
          type: 'smart',
          markerEnd: { type: MarkerType.ArrowClosed, color: '#7c3aed', width: 15, height: 15 },
          data: {
            label: payloads || '',
            color: '#7c3aed',
            dashed: true,
            dim: hasFocus && !touchedByFocus,
            showLabel: Boolean(payloads && showEdgeLabels),
            variant: 'down',
          },
        }
      })

      return {
        nodes: [...laneNodes, ...upPortals, ...termNodes, ...stepNodes, ...downPortals],
        edges: [...upEdges, ...startEdges, ...routeEdges, ...endEdges, ...downEdges],
      }
    }

    // 3) 领域对象图谱
    const W = 200
    const H = 84
    const layoutNodes = catalog.objects.map((o) => ({ id: o.id, width: W, height: H }))
    const pairs = catalog.relationships.map((r) => [r.source, r.target] as [string, string])
    const pos = layoutDagreTB(layoutNodes, pairs, 42, 74)

    const focusObjs = new Set<string>()
    const focusRels = new Set<string>()
    const hasFocus = Boolean(selectedObjectId)
    if (selectedObjectId) {
      focusObjs.add(selectedObjectId)
      catalog.relationships.forEach((r, idx) => {
        if (r.source === selectedObjectId || r.target === selectedObjectId) {
          focusRels.add(`rel-${idx}`)
          focusObjs.add(r.source)
          focusObjs.add(r.target)
        }
      })
    }

    const objNodes: ObjectFlowNode[] = catalog.objects.map((obj) => {
      const group = getGroupName(obj.primary_table)
      return {
        id: obj.id,
        type: 'obj',
        position: pos(obj.id),
        style: { width: W, height: H },
        selected: obj.id === selectedObjectId,
        data: {
          obj,
          group,
          color: GROUP_COLORS[group] || '#475569',
          dim: hasFocus && !focusObjs.has(obj.id),
        },
      }
    })

    const relEdges: SmartEdge[] = catalog.relationships.map((r, idx) => {
      const eid = `rel-${idx}`
      const isDim = hasFocus && !focusRels.has(eid)
      const color = hasFocus && !isDim ? '#2563eb' : '#94a3b8'
      return {
        id: eid,
        source: r.source,
        target: r.target,
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'smart',
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 15, height: 15 },
        data: {
          label: r.type,
          color,
          dim: isDim,
          showLabel: showEdgeLabels || (hasFocus && !isDim),
        },
      }
    })

    return { nodes: objNodes, edges: relEdges }
  }, [
    catalog,
    rulesById,
    mode,
    activeProcess,
    selectedProcessId,
    selectedHandoffIdx,
    selectedStepCode,
    highlightedStepCodes,
    selectedObjectId,
    showEdgeLabels,
    overlayEvidence,
    onOpenProcessFlow,
  ])

  const [layoutVersion, setLayoutVersion] = useState(0)
  const [selectedFlowEdgeId, setSelectedFlowEdgeId] = useState<string | null>(null)
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>(nodes)
  const layoutKey = `${mode}:${activeProcess?.id || ''}:${layoutVersion}`
  const prevLayoutKeyRef = useRef(layoutKey)

  useEffect(() => {
    const layoutReset = prevLayoutKeyRef.current !== layoutKey
    prevLayoutKeyRef.current = layoutKey
    if (layoutReset) {
      setSelectedFlowEdgeId(null)
      setRfNodes(nodes)
      return
    }
    setRfNodes((prev) => {
      const posMap = new Map(prev.map((n) => [n.id, n.position]))
      return nodes.map((n) => ({
        ...n,
        position: posMap.get(n.id) || n.position,
      }))
    })
  }, [nodes, layoutKey, setRfNodes])

  const displayEdges = useMemo(
    () =>
      mode === 'flow' && selectedFlowEdgeId
        ? edges.map((e) => ({ ...e, selected: e.selected || e.id === selectedFlowEdgeId }))
        : edges,
    [edges, mode, selectedFlowEdgeId]
  )

  const fitCanvas = useCallback(() => {
    rf.fitView({ padding: 0.14, duration: 280 })
  }, [rf])

  const resetLayout = useCallback(() => {
    setLayoutVersion((v) => v + 1)
  }, [])

  useEffect(() => {
    const t = window.setTimeout(fitCanvas, 60)
    return () => window.clearTimeout(t)
  }, [mode, activeProcess?.id, isZen, layoutVersion, fitCanvas])

  const focusLabel = useMemo(() => {
    if (mode === 'network') {
      if (selectedProcessId) return catalog.processes.find((p) => p.id === selectedProcessId)?.name || null
      if (selectedHandoffIdx !== null && catalog.handoffs[selectedHandoffIdx]) {
        const h = catalog.handoffs[selectedHandoffIdx]
        return `${h.source_name} → ${h.target_name}`
      }
    } else if (mode === 'flow' && activeProcess && selectedStepCode) {
      const s = activeProcess.nodes.find((n) => n.code === selectedStepCode)
      return s ? `${s.code} ${s.name}` : null
    } else if (mode === 'flow' && activeProcess && highlightedStepCodes.length > 0) {
      return `要素联动 · ${highlightedStepCodes.length} 个活动`
    } else if (mode === 'objects' && selectedObjectId) {
      return catalog.objects.find((o) => o.id === selectedObjectId)?.name || null
    }
    return null
  }, [
    mode,
    catalog,
    activeProcess,
    selectedProcessId,
    selectedHandoffIdx,
    selectedStepCode,
    highlightedStepCodes,
    selectedObjectId,
  ])

  const clearSelection = () => {
    setSelectedFlowEdgeId(null)
    onClearHighlight()
    if (mode === 'network') {
      onSelectProcess(null)
      onSelectHandoff(null)
    } else if (mode === 'flow') {
      onSelectStep(null)
    } else {
      onSelectObject(null)
    }
    onCloseInspector()
  }

  return (
    <div className="rfpm-canvas-wrap" ref={wrapRef}>
      <ReactFlow
        nodes={rfNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_e, n) => {
          if (n.type === 'lane') {
            clearSelection()
            return
          }
          if (n.type === 'terminal' || n.type === 'portal') return
          setSelectedFlowEdgeId(null)
          if (mode === 'network') {
            onSelectHandoff(null)
            onSelectProcess(selectedProcessId === n.id ? null : n.id)
          } else if (mode === 'flow') {
            onSelectStep(selectedStepCode === n.id ? null : n.id)
          } else {
            onSelectObject(selectedObjectId === n.id ? null : n.id)
          }
        }}
        onNodeDoubleClick={(_e, n) => {
          if (mode === 'network' && n.type === 'process') {
            onOpenProcessFlow(n.id)
          }
        }}
        onEdgeClick={(_e, e) => {
          if (mode === 'network' && e.id.startsWith('h-')) {
            const idx = Number(e.id.slice(2))
            onSelectProcess(null)
            onSelectHandoff(selectedHandoffIdx === idx ? null : idx)
          } else if (mode === 'flow') {
            setSelectedFlowEdgeId((prev) => (prev === e.id ? null : e.id))
          }
        }}
        onPaneClick={clearSelection}
        nodesDraggable
        nodesConnectable={false}
        elementsSelectable
        fitView
        minZoom={0.14}
        maxZoom={1.8}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={22} size={1} color="#dfe3ec" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeStrokeWidth={2}
          style={{ width: 148, height: 96, border: '1px solid #e2e8f0', borderRadius: 6 }}
        />

        <Panel position="top-left">
          <div className="rfpm-canvas-hint">
            {mode === 'network' && '单击流程卡按绿(上游)/紫(下游)高亮关联 · 双击进入角色泳道图'}
            {mode === 'flow' &&
              `${activeProcess?.name || ''} · 含「开始/结束」与左右「上游/下游流程」直达卡片`}
            {mode === 'objects' && '25 个领域对象与 22 条语义关系 · 点击节点高亮相邻对象与关联流程'}
          </div>
        </Panel>

        <Panel position="top-right">
          <div className="rfpm-chrome">
            {focusLabel && (
              <span className="rfpm-focus-pill" title={focusLabel}>
                <span>{focusLabel}</span>
                <button type="button" onClick={clearSelection} title="清除聚焦">
                  ✕
                </button>
              </span>
            )}
            <button type="button" className="rfpm-btn is-ghost" onClick={resetLayout} title="恢复默认排版并适配画布">
              重置排版
            </button>
            <button type="button" className="rfpm-btn is-ghost" onClick={fitCanvas} title="适配画布">
              适配画布
            </button>
            <button
              type="button"
              className={`rfpm-btn${showEdgeLabels ? ' is-active' : ' is-ghost'}`}
              onClick={onToggleEdgeLabels}
            >
              边标签
            </button>
            {mode === 'network' && (
              <button
                type="button"
                className={`rfpm-btn${drawerOpen ? ' is-active' : ' is-ghost'}`}
                onClick={onToggleDrawer}
              >
                交接表
              </button>
            )}
            <button
              type="button"
              className={`rfpm-btn${inspectorOpen && rightTab === 'inspector' ? ' is-active' : ' is-ghost'}`}
              onClick={onToggleInspector}
            >
              详情
            </button>
            <button
              type="button"
              className={`rfpm-btn${inspectorOpen && rightTab === 'ledger' ? ' is-active' : ' is-ghost'}`}
              onClick={onToggleLedger}
            >
              六要素台账
            </button>
            <button
              type="button"
              className={`rfpm-btn${isZen ? ' is-primary' : ''}`}
              onClick={onToggleZen}
            >
              {isZen ? '退出全屏' : '全屏'}
            </button>
          </div>
        </Panel>

        {mode === 'network' && (
          <Panel position="bottom-center">
            <div className="rfpm-legend">
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line" style={{ background: '#059669' }} />
                上游流入 / 起点
              </span>
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line" style={{ background: '#2563eb' }} />
                强制卡控交接
              </span>
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line" style={{ background: '#7c3aed' }} />
                下游流出
              </span>
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line is-dashed" />
                扩展数据流
              </span>
            </div>
          </Panel>
        )}

        {mode === 'flow' && (
          <Panel position="bottom-center">
            <div className="rfpm-legend">
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line" style={{ background: '#059669' }} />
                上游触发 / 开始
              </span>
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line" style={{ background: '#2563eb' }} />
                正向流转
              </span>
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line is-dashed" style={{ borderTopColor: '#d97706' }} />
                退回 / 撤回
              </span>
              <span className="rfpm-legend-item">
                <i className="rfpm-legend-line is-dashed" style={{ borderTopColor: '#7c3aed' }} />
                下游交接
              </span>
            </div>
          </Panel>
        )}
      </ReactFlow>
    </div>
  )
}

// ---------- Main Workbench App ----------

export interface ProcessMapAppProps {
  catalog: CatalogData
  embeddedProjectId?: number | null
  focusActivityCode?: string | null
  initialMode?: ViewMode
  compactHeight?: number
}

export function ProcessMapApp({
  catalog,
  embeddedProjectId = null,
  focusActivityCode = null,
  initialMode,
  compactHeight,
}: ProcessMapAppProps) {
  const isEmbedded = embeddedProjectId !== null && embeddedProjectId !== undefined
  const [mode, setMode] = useState<ViewMode>('flow')
  const [leftOpen, setLeftOpen] = useState(!isEmbedded)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [rightTab, setRightTab] = useState<RightTab>('inspector')
  const [ledgerKind, setLedgerKind] = useState<LedgerKind>('all')
  const [ledgerScope, setLedgerScope] = useState<'current' | 'all'>('current')
  const [ledgerQuery, setLedgerQuery] = useState('')
  const [highlightedStepCodes, setHighlightedStepCodes] = useState<string[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isZen, setIsZen] = useState(false)
  const [showEdgeLabels, setShowEdgeLabels] = useState(true)
  const [showObjsSidebar, setShowObjsSidebar] = useState(false)
  const [query, setQuery] = useState('')
  const [handoffFilter, setHandoffFilter] = useState<'all' | 'bound' | 'unbound'>('all')

  const [selectedProcessId, setSelectedProcessId] = useState<string | null>(
    catalog.processes[0] ? catalog.processes[0].id : null
  )
  const [selectedHandoffIdx, setSelectedHandoffIdx] = useState<number | null>(null)
  const [selectedStepCode, setSelectedStepCode] = useState<string | null>(focusActivityCode || null)
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null)

  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [overlayProjectId, setOverlayProjectId] = useState<number | null>(
    isEmbedded ? Number(embeddedProjectId) : null
  )
  const [overlayEvidence, setOverlayEvidence] = useState<ProjectSemanticEvidence | null>(null)
  const [overlayLoading, setOverlayLoading] = useState(false)
  const [overlayError, setOverlayError] = useState('')
  const [overlaySyncing, setOverlaySyncing] = useState(false)
  const [gapDrawerOpen, setGapDrawerOpen] = useState(false)
  const [attachmentsCatalog, setAttachmentsCatalog] = useState<GraphAttachmentItem[]>([])
  const [fieldLineageItems, setFieldLineageItems] = useState<GraphFieldLineageItem[]>([])

  const rulesById = useMemo(() => new Map<string, CatalogRule>(catalog.rules.map((r) => [r.id, r])), [catalog.rules])
  const objectsById = useMemo(
    () => new Map<string, CatalogObject>(catalog.objects.map((o) => [o.id, o])),
    [catalog.objects]
  )
  const activityToProcessId = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of catalog.processes) {
      for (const n of p.nodes) {
        map.set(n.code, p.id)
      }
    }
    return map
  }, [catalog.processes])

  const jumpToEntry = useCallback((entryHash?: string) => {
    if (!entryHash) return
    setIsZen(false)
    window.location.hash = entryHash
  }, [])

  const fetchLineageCatalog = useCallback(async () => {
    try {
      const [attRes, fldRes] = await Promise.all([
        fetch('/api/graph/lineage/attachments'),
        fetch('/api/graph/lineage/fields?limit=100'),
      ])
      if (attRes.ok) {
        const attJson = await attRes.json()
        setAttachmentsCatalog(Array.isArray(attJson.attachments) ? attJson.attachments : [])
      }
      if (fldRes.ok) {
        const fldJson = await fldRes.json()
        setFieldLineageItems(Array.isArray(fldJson.fields) ? fldJson.fields : [])
      }
    } catch {
      // Neo4j 未启动时静默退化为本地设计态目录
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (!isEmbedded) {
      fetch('/api/projects')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled || !d || !Array.isArray(d.items)) return
          const mapped: ProjectListItem[] = d.items
            .map((item: any) => {
              const p = item?.project || item
              if (!p || typeof p.id !== 'number') return null
              return {
                id: p.id,
                project_code: String(p.project_code || ''),
                name: String(p.name || ''),
                branch: String(p.branch || ''),
                project_manager: String(p.project_manager || ''),
                status: String(p.status || ''),
                overall_alert_level: item?.metrics?.overall_alert_level || '',
                eac_overrun_pct: item?.metrics?.eac_overrun_pct,
              }
            })
            .filter(Boolean)
          setProjects(mapped)
        })
        .catch(() => {})
    }
    fetchLineageCatalog()
    return () => {
      cancelled = true
    }
  }, [fetchLineageCatalog, isEmbedded])

  useEffect(() => {
    if (isEmbedded) {
      setOverlayProjectId(Number(embeddedProjectId))
    }
  }, [isEmbedded, embeddedProjectId])

  useEffect(() => {
    if (!focusActivityCode) return
    const pid = activityToProcessId.get(focusActivityCode)
    if (!pid) return
    setMode('flow')
    setSelectedProcessId(pid)
    setSelectedObjectId(null)
    setSelectedStepCode(focusActivityCode)
    setHighlightedStepCodes([])
    setRightTab('inspector')
    setInspectorOpen(true)
  }, [focusActivityCode, activityToProcessId])

  useEffect(() => {
    if (!isEmbedded || !overlayEvidence || focusActivityCode || selectedStepCode) return
    const prefCode =
      overlayEvidence.field_gaps?.find((g) => g.is_overdue)?.activity_code ||
      overlayEvidence.abnormal_stages?.[0]?.activity_code ||
      overlayEvidence.field_gaps?.[0]?.activity_code ||
      ''
    if (!prefCode) return
    const pid = activityToProcessId.get(prefCode)
    if (pid) {
      setSelectedProcessId(pid)
      setSelectedStepCode(prefCode)
    }
  }, [isEmbedded, overlayEvidence, focusActivityCode, selectedStepCode, activityToProcessId])

  const loadProjectEvidence = useCallback(async (pid: number) => {
    setOverlayLoading(true)
    setOverlayError('')
    try {
      const res = await fetch(`/api/graph/projects/${pid}/evidence`)
      if (!res.ok) {
        const txt = await res.text()
        throw new Error(txt || `HTTP ${res.status}`)
      }
      const data: ProjectSemanticEvidence = await res.json()
      setOverlayEvidence(data)
    } catch (err: any) {
      setOverlayEvidence(null)
      setOverlayError(err?.message || '图谱运行态加载失败')
    } finally {
      setOverlayLoading(false)
    }
  }, [])

  useEffect(() => {
    if (overlayProjectId === null) {
      setOverlayEvidence(null)
      setOverlayError('')
      setOverlayLoading(false)
      return
    }
    loadProjectEvidence(overlayProjectId)
  }, [overlayProjectId, loadProjectEvidence])

  const handleSyncGraph = useCallback(async () => {
    setOverlaySyncing(true)
    setOverlayError('')
    try {
      const url = overlayProjectId !== null ? `/api/graph/sync/${overlayProjectId}` : '/api/graph/sync'
      const res = await fetch(url, { method: 'POST' })
      if (!res.ok) {
        const txt = await res.text()
        throw new Error(txt || `HTTP ${res.status}`)
      }
      if (overlayProjectId !== null) {
        await loadProjectEvidence(overlayProjectId)
      } else {
        await fetchLineageCatalog()
      }
    } catch (err: any) {
      setOverlayError(err?.message || '同步失败')
    } finally {
      setOverlaySyncing(false)
    }
  }, [overlayProjectId, loadProjectEvidence, fetchLineageCatalog])

  const attachmentsByObjectName = useMemo(() => {
    const map = new Map<string, GraphAttachmentItem[]>()
    for (const att of attachmentsCatalog) {
      for (const name of att.object_names || []) {
        const list = map.get(name) || []
        list.push(att)
        map.set(name, list)
      }
    }
    return map
  }, [attachmentsCatalog])

  const fieldsByObjectId = useMemo(() => {
    const map = new Map<string, GraphFieldLineageItem[]>()
    for (const f of fieldLineageItems) {
      if (!f.object_id) continue
      const list = map.get(f.object_id) || []
      list.push(f)
      map.set(f.object_id, list)
    }
    return map
  }, [fieldLineageItems])

  const stageStateByCode = useMemo(() => {
    const map = new Map<string, GraphStageState>()
    for (const st of overlayEvidence?.stage_states || []) {
      if (st.activity_code) map.set(st.activity_code, st)
    }
    for (const ab of overlayEvidence?.abnormal_stages || []) {
      if (ab.activity_code && !map.has(ab.activity_code)) {
        map.set(ab.activity_code, {
          activity_code: ab.activity_code,
          state: ab.state || '',
          status: ab.status || '',
          color: ab.color || 'orange',
          missing_count: Number(ab.missing_count || 0),
          inversion_count: Number(ab.inversion_count || 0),
          alert_count: (ab.triggered_alerts || []).length,
        })
      }
    }
    return map
  }, [overlayEvidence])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isZen) setIsZen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isZen])

  const openProcessFlow = useCallback((pid: string, stepCode?: string) => {
    setSelectedProcessId(pid)
    setSelectedObjectId(null)
    setSelectedStepCode(stepCode || null)
    setHighlightedStepCodes([])
    setSelectedHandoffIdx(null)
    setMode('flow')
    if (stepCode) {
      setRightTab('inspector')
      setInspectorOpen(true)
    } else if (rightTab === 'inspector') {
      setInspectorOpen(false)
    }
  }, [rightTab])

  const openObject = useCallback((oid: string) => {
    setSelectedStepCode(null)
    setSelectedObjectId(oid)
    setHighlightedStepCodes([])
    setRightTab('inspector')
    setInspectorOpen(true)
  }, [])

  const q = query.trim().toLowerCase()
  const matchedProcs = useMemo(
    () =>
      catalog.processes.filter((p) => {
        if (!q) return true
        if (p.name.toLowerCase().includes(q)) return true
        return p.nodes.some(
          (n) =>
            n.code.toLowerCase().includes(q) ||
            n.name.toLowerCase().includes(q) ||
            (n.primary_role || '').toLowerCase().includes(q)
        )
      }),
    [catalog.processes, q]
  )

  const matchedObjs = useMemo(
    () =>
      catalog.objects.filter(
        (o) =>
          !q ||
          o.name.toLowerCase().includes(q) ||
          (o.primary_table || '').toLowerCase().includes(q) ||
          o.fields.some((f) => f.key.toLowerCase().includes(q))
      ),
    [catalog.objects, q]
  )

  const filteredHandoffs = useMemo(
    () =>
      catalog.handoffs.filter((h) => {
        if (handoffFilter === 'bound' && !h.bound) return false
        if (handoffFilter === 'unbound' && h.bound) return false
        if (selectedProcessId && h.source_model_id !== selectedProcessId && h.target_model_id !== selectedProcessId) {
          return false
        }
        return true
      }),
    [catalog.handoffs, handoffFilter, selectedProcessId]
  )

  const activeProc = catalog.processes.find((p) => p.id === selectedProcessId) || null
  const flowProc = activeProc || catalog.processes[0] || null
  const activeStep = flowProc?.nodes.find((n) => n.code === selectedStepCode) || null
  const activeHandoff: CatalogHandoff | null =
    selectedHandoffIdx !== null ? catalog.handoffs[selectedHandoffIdx] || null : null
  const activeObj = catalog.objects.find((o) => o.id === selectedObjectId) || null

  const ledgerData = useMemo(() => {
    const useCurrentFlow = mode === 'flow' && ledgerScope === 'current' && Boolean(flowProc)
    const scopeProcs = useCurrentFlow && flowProc ? [flowProc] : catalog.processes
    const scopeHandoffs =
      useCurrentFlow && flowProc
        ? catalog.handoffs.filter(
            (h) => h.source_model_id === flowProc.id || h.target_model_id === flowProc.id
          )
        : catalog.handoffs

    interface LedgerItem {
      id: string
      kind: Exclude<LedgerKind, 'all'>
      title: string
      badge: string
      meta: string
      stepCodes: string[]
      processId?: string
      objectId?: string
      attachments?: string[]
      tables?: string[]
      runtimeTag?: { label: string; tone: 'green' | 'red' | 'amber' | 'gray' }
    }

    const items: LedgerItem[] = []

    // 1) 业务对象
    const objUsage = new Map<
      string,
      { produced: boolean; consumed: boolean; codes: Set<string>; procId?: string }
    >()
    for (const p of scopeProcs) {
      for (const n of p.nodes) {
        for (const inp of n.inputs) {
          const u = objUsage.get(inp.id) || { produced: false, consumed: false, codes: new Set() }
          u.consumed = true
          u.codes.add(n.code)
          if (!u.procId) u.procId = p.id
          objUsage.set(inp.id, u)
        }
        for (const out of n.outputs) {
          const u = objUsage.get(out.id) || { produced: false, consumed: false, codes: new Set() }
          u.produced = true
          u.codes.add(n.code)
          if (!u.procId) u.procId = p.id
          objUsage.set(out.id, u)
        }
      }
    }
    const objPool = useCurrentFlow
      ? [...objUsage.keys()]
          .map((oid) => objectsById.get(oid))
          .filter((o): o is CatalogObject => Boolean(o))
      : catalog.objects
    for (const obj of objPool) {
      const u = objUsage.get(obj.id)
      const badge =
        u?.produced && u?.consumed ? '产/用' : u?.produced ? '产出' : u?.consumed ? '引用' : '定义'
      const stepCodes = u ? [...u.codes] : []
      const atts = (attachmentsByObjectName.get(obj.name) || []).map((a) => a.code || `附件${a.no}`)
      const objFields = fieldsByObjectId.get(obj.id) || []
      const tables = [
        ...new Set([
          ...obj.tables.map((t) => t.table),
          ...objFields.map((f) => f.table),
        ].filter(Boolean)),
      ]
      items.push({
        id: `obj-${obj.id}`,
        kind: 'object',
        title: obj.name,
        badge,
        meta: `${obj.fields.length} 字段 · ${obj.rule_ids.length} 规则${stepCodes.length ? ` · 涉及 ${stepCodes.length} 步` : ''}`,
        stepCodes,
        processId: u?.procId,
        objectId: obj.id,
        attachments: atts,
        tables,
      })
    }

    // 2) 业务角色
    const roleMap = new Map<
      string,
      { leadCodes: Set<string>; coCodes: Set<string>; procId: string }
    >()
    for (const p of scopeProcs) {
      for (const n of p.nodes) {
        if (n.primary_role) {
          const r = roleMap.get(n.primary_role) || {
            leadCodes: new Set(),
            coCodes: new Set(),
            procId: p.id,
          }
          r.leadCodes.add(n.code)
          roleMap.set(n.primary_role, r)
        }
        for (const cr of n.co_roles) {
          const r = roleMap.get(cr) || { leadCodes: new Set(), coCodes: new Set(), procId: p.id }
          r.coCodes.add(n.code)
          roleMap.set(cr, r)
        }
      }
    }
    for (const [roleName, r] of roleMap.entries()) {
      const allCodes = [...new Set([...r.leadCodes, ...r.coCodes])]
      items.push({
        id: `role-${roleName}`,
        kind: 'role',
        title: roleName,
        badge: r.leadCodes.size > 0 ? '主责' : '协同',
        meta: `主责 ${r.leadCodes.size} 步 · 协同 ${r.coCodes.size} 步`,
        stepCodes: allCodes,
        processId: r.procId,
      })
    }

    // 3) 业务行为
    for (const p of scopeProcs) {
      for (const n of p.nodes) {
        const st = stageStateByCode.get(n.code)
        const stMeta = st ? getStageStatusMeta(st) : undefined
        items.push({
          id: `act-${n.code}`,
          kind: 'action',
          title: `${n.code} ${n.name}`,
          badge: n.primary_role,
          meta: `输入 ${n.inputs.length} · 输出 ${n.outputs.length}${n.rule_ids.length ? ` · ${n.rule_ids.length} 规则` : ''}`,
          stepCodes: [n.code],
          processId: p.id,
          runtimeTag: stMeta,
        })
      }
    }

    // 4) 业务事件 (跨流程交接 + 步骤触发事件)
    scopeHandoffs.forEach((h, i) => {
      const isUp = useCurrentFlow && flowProc && h.target_model_id === flowProc.id
      const isDown = useCurrentFlow && flowProc && h.source_model_id === flowProc.id
      const relatedActs =
        isDown && flowProc
          ? (flowProc.external_handoffs || [])
              .filter((eh) => eh.target_model_id === h.target_model_id && eh.activity)
              .map((eh) => eh.activity as string)
          : []
      items.push({
        id: `evt-h-${i}`,
        kind: 'event',
        title: isUp
          ? `${h.source_name} → 本流程`
          : isDown
            ? `本流程 → ${h.target_name}`
            : `${h.source_name} → ${h.target_name}`,
        badge: isUp ? '上游触发' : isDown ? '下游交接' : '跨流程交接',
        meta: h.payload?.length ? h.payload.join('、') : h.condition || h.kind,
        stepCodes: [...new Set(relatedActs)],
        processId: isUp ? h.source_model_id : h.target_model_id,
      })
    })
    const triggerGroups = new Map<string, { codes: Set<string>; procId: string }>()
    for (const p of scopeProcs) {
      for (const n of p.nodes) {
        const trg = (n.trigger || '').trim()
        if (!trg) continue
        const g = triggerGroups.get(trg) || { codes: new Set(), procId: p.id }
        g.codes.add(n.code)
        triggerGroups.set(trg, g)
      }
    }
    for (const [trg, g] of triggerGroups.entries()) {
      const codes = [...g.codes]
      items.push({
        id: `evt-t-${trg}`,
        kind: 'event',
        title: trg,
        badge: '步骤触发',
        meta: `触发活动：${codes.join('、')}`,
        stepCodes: codes,
        processId: g.procId,
      })
    }

    // 5) 业务规则
    const ruleSteps = new Map<string, { codes: Set<string>; procId?: string }>()
    for (const p of scopeProcs) {
      for (const n of p.nodes) {
        for (const rid of n.rule_ids) {
          const rs = ruleSteps.get(rid) || { codes: new Set(), procId: p.id }
          rs.codes.add(n.code)
          ruleSteps.set(rid, rs)
        }
      }
    }
    const rulePool = useCurrentFlow
      ? [
          ...new Set([
            ...ruleSteps.keys(),
            ...objPool.flatMap((o) => o.rule_ids),
          ]),
        ]
          .map((rid) => rulesById.get(rid))
          .filter((r): r is CatalogRule => Boolean(r))
      : catalog.rules
    for (const r of rulePool) {
      const rs = ruleSteps.get(r.id)
      const codes = rs ? [...rs.codes] : []
      items.push({
        id: `rule-${r.id}`,
        kind: 'rule',
        title: r.name,
        badge: r.executable ? '原生可执行' : '文本条款',
        meta: r.expression || (codes.length ? `绑定活动：${codes.join('、')}` : '制度约束条款'),
        stepCodes: codes,
        processId: rs?.procId,
      })
    }

    // 6) 业务状态 (决策选项 + 路由流转条件)
    for (const p of scopeProcs) {
      for (const n of p.nodes) {
        for (const d of n.decisions || []) {
          items.push({
            id: `state-d-${n.code}-${d.key}`,
            kind: 'state',
            title: d.label || d.key,
            badge: '决策状态',
            meta: `${n.code}${d.options?.length ? ` · ${d.options.join(' / ')}` : ''}`,
            stepCodes: [n.code],
            processId: p.id,
          })
        }
      }
    }
    const condGroups = new Map<string, { isReturn: boolean; codes: Set<string>; procId: string }>()
    for (const p of scopeProcs) {
      for (const r of p.routes) {
        const cond = (r.condition || '').trim()
        if (!cond) continue
        const isReturn = r.kind === 'return' || r.kind === 'withdraw'
        const g = condGroups.get(cond) || { isReturn, codes: new Set(), procId: p.id }
        g.codes.add(r.source)
        g.codes.add(r.target)
        condGroups.set(cond, g)
      }
    }
    for (const [cond, g] of condGroups.entries()) {
      const codes = [...g.codes]
      items.push({
        id: `state-c-${cond}`,
        kind: 'state',
        title: cond,
        badge: g.isReturn ? '退回条件' : '流转状态',
        meta: `关联活动：${codes.slice(0, 4).join('、')}${codes.length > 4 ? ` +${codes.length - 4}` : ''}`,
        stepCodes: codes,
        processId: g.procId,
      })
    }

    const counts: Record<LedgerKind, number> = {
      all: items.length,
      object: 0,
      role: 0,
      action: 0,
      event: 0,
      rule: 0,
      state: 0,
    }
    for (const it of items) {
      counts[it.kind] += 1
    }
    return { items, counts }
  }, [catalog, mode, ledgerScope, flowProc, objectsById, rulesById, attachmentsByObjectName, fieldsByObjectId, stageStateByCode])

  const filteredLedgerItems = useMemo(() => {
    const lq = ledgerQuery.trim().toLowerCase()
    return ledgerData.items.filter((it) => {
      if (ledgerKind !== 'all' && it.kind !== ledgerKind) return false
      if (!lq) return true
      return (
        it.title.toLowerCase().includes(lq) ||
        it.meta.toLowerCase().includes(lq) ||
        it.badge.toLowerCase().includes(lq)
      )
    })
  }, [ledgerData.items, ledgerKind, ledgerQuery])

  const flowUpstreamPeers = useMemo(() => {
    if (!flowProc) return []
    const seen = new Map<string, string>()
    catalog.handoffs.forEach((h) => {
      if (h.target_model_id === flowProc.id && !seen.has(h.source_model_id)) {
        seen.set(h.source_model_id, h.source_name)
      }
    })
    return [...seen.entries()]
  }, [catalog.handoffs, flowProc])

  const flowDownstreamPeers = useMemo(() => {
    if (!flowProc) return []
    const seen = new Map<string, string>()
    catalog.handoffs.forEach((h) => {
      if (h.source_model_id === flowProc.id && !seen.has(h.target_model_id)) {
        seen.set(h.target_model_id, h.target_name)
      }
    })
    return [...seen.entries()]
  }, [catalog.handoffs, flowProc])

  const renderInspector = () => {
    if (mode === 'network') {
      if (activeHandoff) {
        return {
          title: '跨流程交接详情',
          badge: activeHandoff.bound ? (activeHandoff.required ? '强制卡控' : '已绑定') : '数据流',
          content: (
            <>
              <div className="rfpm-kv">
                <strong>上游来源流程：</strong>
                <button
                  type="button"
                  className="rfpm-link-btn"
                  onClick={() => openProcessFlow(activeHandoff.source_model_id)}
                >
                  {activeHandoff.source_name}
                </button>
                <br />
                <strong>下游目标流程：</strong>
                <button
                  type="button"
                  className="rfpm-link-btn"
                  onClick={() => openProcessFlow(activeHandoff.target_model_id)}
                >
                  {activeHandoff.target_name}
                </button>
                <br />
                <strong>交接类型：</strong>
                <code>{activeHandoff.kind}</code>
              </div>
              {activeHandoff.payload && activeHandoff.payload.length > 0 && (
                <div>
                  <div className="rfpm-sec-title">交付物 / 数据载荷</div>
                  <div className="rfpm-chip-row">
                    {activeHandoff.payload.map((item) => (
                      <span key={item} className="rfpm-badge is-blue">
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {activeHandoff.condition && (
                <div>
                  <div className="rfpm-sec-title">触发条件</div>
                  <div className="rfpm-kv">{activeHandoff.condition}</div>
                </div>
              )}
              {activeHandoff.bound && (
                <div className="rfpm-subcard">
                  <div className="rfpm-sec-title">本地卡控绑定</div>
                  <div className="rfpm-kv">
                    <code>{activeHandoff.binding_source}</code> → <code>{activeHandoff.binding_target}</code>
                  </div>
                </div>
              )}
            </>
          ),
        }
      }
      if (activeProc) {
        const outs = catalog.handoffs.filter((h) => h.source_model_id === activeProc.id)
        const ins = catalog.handoffs.filter((h) => h.target_model_id === activeProc.id)
        return {
          title: activeProc.name,
          badge: `${activeProc.step_count} 步`,
          content: (
            <>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="rfpm-btn is-primary"
                  onClick={() => openProcessFlow(activeProc.id)}
                >
                  进入角色泳道图 →
                </button>
                <button
                  type="button"
                  className="rfpm-btn"
                  onClick={() => {
                    setSelectedProcessId(null)
                    setInspectorOpen(false)
                  }}
                >
                  取消聚焦
                </button>
              </div>
              <div className="rfpm-kv">
                <strong>参与角色（{activeProc.lanes.length}）：</strong>
                {activeProc.lanes.join('、')}
                <br />
                <strong>内部路由：</strong>
                {activeProc.route_count} 条 · <strong>上下游交接：</strong>上游 {ins.length} / 下游 {outs.length}
              </div>
              <div>
                <div className="rfpm-sec-title">上游输入流程（{ins.length}）</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {ins.length ? (
                    ins.map((h, i) => (
                      <div key={i} className="rfpm-subcard">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <button
                            type="button"
                            className="rfpm-link-btn"
                            onClick={() => openProcessFlow(h.source_model_id)}
                          >
                            ← {h.source_name}
                          </button>
                          <span className={`rfpm-badge ${h.bound ? (h.required ? 'is-amber' : 'is-green') : ''}`}>
                            {h.bound ? (h.required ? '强制卡控' : '已绑定') : '数据流'}
                          </span>
                        </div>
                        {h.payload && h.payload.length > 0 && (
                          <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3 }}>
                            输入：{h.payload.join('、')}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: 12, color: '#059669' }}>源头流程（直接由「开始 · 业务起点」启动）。</div>
                  )}
                </div>
              </div>
              <div>
                <div className="rfpm-sec-title">下游去向流程（{outs.length}）</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {outs.length ? (
                    outs.map((h, i) => (
                      <div key={i} className="rfpm-subcard">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <button
                            type="button"
                            className="rfpm-link-btn"
                            onClick={() => openProcessFlow(h.target_model_id)}
                          >
                            → {h.target_name}
                          </button>
                          <span className={`rfpm-badge ${h.bound ? (h.required ? 'is-amber' : 'is-green') : ''}`}>
                            {h.bound ? (h.required ? '强制卡控' : '已绑定') : '数据流'}
                          </span>
                        </div>
                        {h.payload && h.payload.length > 0 && (
                          <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3 }}>
                            交付物：{h.payload.join('、')}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: 12, color: '#64748b' }}>终点收口流程。</div>
                  )}
                </div>
              </div>
              <div>
                <div className="rfpm-sec-title">活动清单（{activeProc.nodes.length}）</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {activeProc.nodes.map((n) => (
                    <button
                      key={n.code}
                      type="button"
                      className="rfpm-nav-item"
                      style={{ border: '1px solid #f1f5f9' }}
                      onClick={() => openProcessFlow(activeProc.id, n.code)}
                    >
                      <span className="rfpm-nav-name">
                        <code>{n.code}</code> {n.name}
                      </span>
                      <span className="rfpm-nav-meta">{n.primary_role}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          ),
        }
      }
      return {
        title: '项目管理全景概览',
        badge: `${catalog.summary.process_count} 流程`,
        content: (
          <div className="rfpm-kv">
            点击画布中任意流程卡片或交接连线查看详细上下游与活动清单；双击流程卡片直接进入角色泳道图。
          </div>
        ),
      }
    }

    if (mode === 'flow' && !(selectedObjectId && !selectedStepCode)) {
      if (!activeStep || !flowProc) {
        return {
          title: flowProc?.name || '流程活动详情',
          badge: `${flowProc?.step_count || 0} 步`,
          content: <div className="rfpm-kv">点击画布中任意活动节点，查看主责/协同角色、输入输出对象与制度规则。</div>,
        }
      }
      const stepRules = activeStep.rule_ids.map((rid) => rulesById.get(rid)).filter(Boolean) as CatalogRule[]
      const stepHandoffs = (flowProc.external_handoffs || []).filter((h) => h.activity === activeStep.code)
      const stepStageState = stageStateByCode.get(activeStep.code)
      const stepAlerts: GraphRuleAlert[] = (overlayEvidence?.rule_alerts || []).filter(
        (a) => a.activity_code === activeStep.code
      )
      const stepCosts: GraphCostAttribution[] = (overlayEvidence?.cost_attributions || []).filter(
        (c) => c.activity_code === activeStep.code
      )
      const stepEvents = (overlayEvidence?.change_risk_events || []).filter(
        (e) => e.activity_code === activeStep.code
      )
      const stepGaps: GraphFieldGap[] = (overlayEvidence?.field_gaps || []).filter(
        (gp) => gp.activity_code === activeStep.code
      )
      const stepStageMeta = stepStageState ? getStageStatusMeta(stepStageState) : null

      // Combine full Neo4j field lineage (producer/consumer) + project-evidence field lineage for activeStep
      const stepFieldMap = new Map<string, GraphFieldLineageItem>()
      for (const fl of fieldLineageItems) {
        const matched =
          (fl.producer_activities || []).some((a) => a.code === activeStep.code) ||
          (fl.consumer_activities || []).some((a) => a.code === activeStep.code)
        if (matched) {
          stepFieldMap.set(`${fl.table}.${fl.column}`, fl)
        }
      }
      for (const fl of overlayEvidence?.related_field_lineage || []) {
        if (fl.activity_code === activeStep.code) {
          const key = `${fl.table}.${fl.column}`
          if (!stepFieldMap.has(key)) stepFieldMap.set(key, fl)
        }
      }
      const stepFields = [...stepFieldMap.values()]

      return {
        title: `${activeStep.code} · ${activeStep.name}`,
        badge: activeStep.primary_role,
        content: (
          <>
            {overlayEvidence && (
              <div className="rfpm-runtime-box">
                <div className="rfpm-runtime-box-head">
                  <strong>Neo4j 实景诊断 · {overlayEvidence.project?.name || `#${overlayProjectId}`}</strong>
                  {stepStageMeta && (
                    <span className={`rfpm-runtime-pill is-${stepStageMeta.tone}`}>{stepStageMeta.label}</span>
                  )}
                </div>
                {stepStageState && (
                  <div style={{ fontSize: 11.5, color: '#475569' }}>
                    环节状态：<strong>{stepStageState.status || stepStageState.state || '—'}</strong>
                    {stepStageState.missing_count > 0 && ` · 缺失项 ${stepStageState.missing_count}`}
                    {stepStageState.inversion_count > 0 && ` · 倒挂项 ${stepStageState.inversion_count}`}
                  </div>
                )}
                {stepCosts.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {stepCosts.map((c, idx) => (
                      <div key={idx} className="rfpm-runtime-row">
                        <span>
                          <strong>{c.category || c.group}</strong>（预算 {formatWan(c.budget)} / 实际{' '}
                          {formatWan(c.actual)}）
                        </span>
                        <span className={`rfpm-runtime-pill ${c.is_overrun ? 'is-amber' : 'is-green'}`}>
                          {c.is_overrun ? `超支 ${formatWan(c.variance)}` : '未超支'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {stepAlerts.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {stepAlerts.map((al, idx) => (
                      <div key={idx} className="rfpm-runtime-alert">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <strong>{al.rule_name || al.title}</strong>
                          <span className="rfpm-runtime-pill is-red">{al.alert_level || '违规'}</span>
                        </div>
                        {al.fact && <div style={{ color: '#475569', marginTop: 2 }}>{al.fact}</div>}
                        {(al.rule_citation || al.policy_clause) && (
                          <div style={{ color: '#b91c1c', marginTop: 2 }}>
                            依据：{al.rule_citation || al.policy_clause}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {stepEvents.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {stepEvents.map((ev, idx) => (
                      <div key={idx} className="rfpm-runtime-alert">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <strong>
                            {ev.record_type || '事件'} · {ev.title}
                          </strong>
                          {ev.alert_level && <span className="rfpm-runtime-pill is-amber">{ev.alert_level}</span>}
                        </div>
                        {ev.description && <div style={{ color: '#475569', marginTop: 2 }}>{ev.description}</div>}
                      </div>
                    ))}
                  </div>
                )}
                {stepGaps.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: '#991b1b' }}>
                      超时未填与字段缺口（{stepGaps.length}）
                    </div>
                    {stepGaps.map((gp) => (
                      <div key={gp.uid} className={`rfpm-runtime-gap${gp.is_overdue ? ' is-overdue' : ''}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                          <strong style={{ fontSize: 11.5 }}>{gp.title}</strong>
                          <span className={`rfpm-runtime-pill ${gp.is_overdue ? 'is-red' : 'is-amber'}`}>
                            {gp.is_overdue
                              ? `超时 ${gp.overdue_days} 天`
                              : gp.gap_type === 'empty_required_field'
                                ? '必填空值'
                                : '缺报'}
                          </span>
                        </div>
                        {gp.fact && <div style={{ color: '#475569', marginTop: 2 }}>{gp.fact}</div>}
                        <div className="rfpm-runtime-gap-meta">
                          <span>
                            {gp.table ? <code>{gp.table}{gp.column ? `.${gp.column}` : ''}</code> : '—'}
                            {gp.owner_role ? ` · 主责：${gp.owner_role}` : ''}
                          </span>
                          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                            {(gp.attachments || []).map((att) => (
                              <span key={att.no ?? att.code} className="rfpm-badge is-blue">
                                {att.code || `附件${att.no}`}
                              </span>
                            ))}
                            {gp.entry_hash && (
                              <button
                                type="button"
                                className="rfpm-link-btn"
                                style={{ fontSize: 11.5, fontWeight: 600 }}
                                onClick={() => jumpToEntry(gp.entry_hash)}
                                title={gp.entry_label || '跳转去补录'}
                              >
                                去补录 →
                              </button>
                            )}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {!stepStageState && !stepCosts.length && !stepAlerts.length && !stepEvents.length && !stepGaps.length && (
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>该项目在本节点暂无运行态异常记录。</div>
                )}
              </div>
            )}

            <div className="rfpm-kv">
              <strong>主责角色：</strong>
              {activeStep.primary_role}
              {activeStep.co_roles.length > 0 && (
                <>
                  <br />
                  <strong>协同角色：</strong>
                  {activeStep.co_roles.join('、')}
                </>
              )}
              <br />
              <strong>触发条件：</strong>
              {activeStep.trigger || '前序活动完成或业务事件触发'}
              <br />
              <strong>产出成果：</strong>
              {activeStep.outcome || '形成本环节标准业务记录'}
            </div>
            {stepHandoffs.length > 0 && (
              <div>
                <div className="rfpm-sec-title">本步骤触发的下游交接（{stepHandoffs.length}）</div>
                <div className="rfpm-chip-row">
                  {stepHandoffs.map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      className="rfpm-btn is-active"
                      onClick={() => openProcessFlow(h.target_model_id)}
                    >
                      → {h.target_name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <div className="rfpm-sec-title">输入对象（{activeStep.inputs.length}）</div>
              <div className="rfpm-chip-row">
                {activeStep.inputs.length ? (
                  activeStep.inputs.map((o) => (
                    <button key={o.id} type="button" className="rfpm-btn" onClick={() => openObject(o.id)}>
                      {o.name}
                    </button>
                  ))
                ) : (
                  <span style={{ fontSize: 12, color: '#64748b' }}>无显式输入对象</span>
                )}
              </div>
            </div>
            <div>
              <div className="rfpm-sec-title">输出对象（{activeStep.outputs.length}）</div>
              <div className="rfpm-chip-row">
                {activeStep.outputs.length ? (
                  activeStep.outputs.map((o) => (
                    <button key={o.id} type="button" className="rfpm-btn is-active" onClick={() => openObject(o.id)}>
                      {o.name}
                    </button>
                  ))
                ) : (
                  <span style={{ fontSize: 12, color: '#64748b' }}>无显式输出对象</span>
                )}
              </div>
            </div>
            <div>
              <div className="rfpm-sec-title">适用制度规则（{stepRules.length}）</div>
              {stepRules.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {stepRules.map((r) => (
                    <div key={r.id} className="rfpm-subcard">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <strong style={{ fontSize: 12 }}>{r.name}</strong>
                        <span className={`rfpm-badge ${r.executable ? 'is-blue' : ''}`}>
                          {r.executable ? '原生可执行' : '文本条款'}
                        </span>
                      </div>
                      {r.citation && (
                        <div style={{ fontSize: 11, color: '#2563eb', marginTop: 2 }}>制度出处：{r.citation}</div>
                      )}
                      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3, lineHeight: 1.5 }}>
                        {r.expression || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#64748b' }}>未直接绑定校验规则。</div>
              )}
            </div>
            <details className="rfpm-lineage-collapse">
              <summary className="rfpm-lineage-summary">
                <span>关联数据表与字段血缘（Neo4j · {stepFields.length}）</span>
                <span className="rfpm-lineage-hint">展开查看 ▸</span>
              </summary>
              <div className="rfpm-lineage-body">
                {stepFields.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {stepFields.slice(0, 14).map((fl) => {
                      const atts = normalizeAttCodes(fl.attachments)
                      return (
                        <div key={`${fl.table}.${fl.column}`} className="rfpm-subcard">
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                            <code style={{ fontSize: 11.5 }}>
                              {fl.table}.{fl.column}
                            </code>
                            <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
                              {fl.required && <span className="rfpm-badge is-amber">必填</span>}
                              {atts.map((ac) => (
                                <span key={ac} className="rfpm-badge is-blue">
                                  {ac}
                                </span>
                              ))}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#475569', marginTop: 2 }}>
                            {fl.semantic_field}
                            {fl.object_name ? ` · 对象：${fl.object_name}` : ''}
                          </div>
                        </div>
                      )
                    })}
                    {stepFields.length > 14 && (
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        仅展示前 14 条字段血缘，共 {stepFields.length} 个关联字段。
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    {fieldLineageItems.length
                      ? '该节点暂无显式 DBTable 字段映射。'
                      : '未检测到图谱字段血缘缓存，可点击右上角「同步图谱」刷新。'}
                  </div>
                )}
              </div>
            </details>
          </>
        ),
      }
    }

    if (!activeObj) {
      return {
        title: '领域对象详情',
        badge: `${catalog.summary.object_count} 对象`,
        content: <div className="rfpm-kv">点击图谱中任意对象节点查看字段定义、关联关系与关联流程活动。</div>,
      }
    }
    const objRules = activeObj.rule_ids.map((rid) => rulesById.get(rid)).filter(Boolean) as CatalogRule[]
    const outRels = catalog.relationships.filter((r) => r.source === activeObj.id)
    const inRels = catalog.relationships.filter((r) => r.target === activeObj.id)
    const objAtts = attachmentsByObjectName.get(activeObj.name) || []
    const objLineageFields = fieldsByObjectId.get(activeObj.id) || []
    return {
      title: activeObj.name,
      badge: `${activeObj.fields.length} 字段`,
      content: (
        <>
          <div className="rfpm-kv">
            <strong>业务分组：</strong>
            {getGroupName(activeObj.primary_table)}
            <br />
            <strong>本地映射表：</strong>
            {activeObj.tables.length ? activeObj.tables.map((t) => t.table).join('、') : '未映射'}
            {objAtts.length > 0 && (
              <>
                <br />
                <strong>对应制度附件：</strong>
                <span className="rfpm-chip-row" style={{ display: 'inline-flex', marginLeft: 4 }}>
                  {objAtts.map((att) => (
                    <span key={att.no} className="rfpm-badge is-blue" title={att.name}>
                      {att.code} · {att.name}
                    </span>
                  ))}
                </span>
              </>
            )}
          </div>
          {objLineageFields.length > 0 && (
            <details className="rfpm-lineage-collapse">
              <summary className="rfpm-lineage-summary">
                <span>Neo4j 字段血缘绑定（{objLineageFields.length}）</span>
                <span className="rfpm-lineage-hint">展开查看 ▸</span>
              </summary>
              <div className="rfpm-lineage-body">
                <div className="rfpm-chip-row">
                  {objLineageFields.slice(0, 12).map((fl) => (
                    <span key={`${fl.table}.${fl.column}`} className="rfpm-badge">
                      {fl.table}.{fl.column} → {fl.semantic_field}
                    </span>
                  ))}
                </div>
              </div>
            </details>
          )}
          <div>
            <div className="rfpm-sec-title">属性字段（{activeObj.fields.length}）</div>
            <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 6 }}>
              <table className="rfpm-table">
                <thead>
                  <tr>
                    <th>字段</th>
                    <th>类型</th>
                    <th>必填</th>
                  </tr>
                </thead>
                <tbody>
                  {activeObj.fields.map((f) => (
                    <tr key={f.key}>
                      <td>
                        <code>{f.key}</code>
                      </td>
                      <td>{f.type || 'string'}</td>
                      <td>{f.required ? <span className="rfpm-badge is-amber">必填</span> : '可选'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <div className="rfpm-sec-title">对象关系（{outRels.length + inRels.length}）</div>
            <div className="rfpm-chip-row">
              {outRels.map((r, i) => (
                <button key={`o-${i}`} type="button" className="rfpm-btn" onClick={() => openObject(r.target)}>
                  → {r.type} · {r.target_name}
                </button>
              ))}
              {inRels.map((r, i) => (
                <button key={`i-${i}`} type="button" className="rfpm-btn" onClick={() => openObject(r.source)}>
                  ← {r.source_name} · {r.type}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="rfpm-sec-title">
              关联流程活动（产出 {activeObj.producers.length} · 使用 {activeObj.consumers.length}）
            </div>
            <div className="rfpm-chip-row">
              {activeObj.producers.map((s) => (
                <button
                  key={`p-${s.process_id}-${s.code}`}
                  type="button"
                  className="rfpm-btn is-active"
                  onClick={() => openProcessFlow(s.process_id, s.code)}
                >
                  产出 · {s.code} {s.name}
                </button>
              ))}
              {activeObj.consumers.map((s) => (
                <button
                  key={`c-${s.process_id}-${s.code}`}
                  type="button"
                  className="rfpm-btn"
                  onClick={() => openProcessFlow(s.process_id, s.code)}
                >
                  使用 · {s.code} {s.name}
                </button>
              ))}
            </div>
          </div>
          {objRules.length > 0 && (
            <div>
              <div className="rfpm-sec-title">适用规则（{objRules.length}）</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {objRules.map((r) => (
                  <div key={r.id} className="rfpm-subcard">
                    <strong style={{ fontSize: 12 }}>{r.name}</strong>
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{r.expression || '—'}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ),
    }
  }

  const inspector = renderInspector()
  const expandObjs = showObjsSidebar || Boolean(q) || mode === 'objects'

  return (
    <div
      className={`rfpm-shell${isEmbedded ? ' is-embedded' : ''}${isZen ? ' is-zen' : ''}`}
      style={isEmbedded && !isZen && compactHeight ? { height: `${compactHeight}px` } : undefined}
    >
      <div className="rfpm-topbar">
        <div className="rfpm-topbar-group">
          <button
            type="button"
            className={`rfpm-btn${leftOpen ? ' is-active' : ''}`}
            onClick={() => setLeftOpen((v) => !v)}
          >
            {leftOpen ? '◧ 目录' : '☰ 目录'}
          </button>
          <div className="rfpm-tabs" role="tablist">
            <span className="rfpm-tab is-active" role="tab" aria-selected={true}>
              业务泳道图
            </span>
          </div>
          <span className="rfpm-kpi-pill">
            {catalog.summary.process_count} 流程 · {catalog.summary.step_count} 活动 · {catalog.summary.handoff_count} 交接 ·{' '}
            {catalog.summary.object_count} 对象
          </span>
        </div>

        <div className="rfpm-topbar-group">
          {isEmbedded ? (
            <span className="rfpm-badge is-blue">
              当前项目实景{overlayEvidence?.project?.project_code ? ` · ${overlayEvidence.project.project_code}` : ''}
            </span>
          ) : (
            <select
              className="rfpm-project-select"
              aria-label="运行态项目图谱视角切换"
              value={overlayProjectId === null ? '' : String(overlayProjectId)}
              onChange={(e) => {
                const val = e.target.value
                setOverlayProjectId(val ? Number(val) : null)
              }}
            >
              <option value="">视角：制度设计态（110活动）</option>
              {projects.map((p) => {
                const alertMark =
                  p.overall_alert_level && ['红', '橙'].includes(p.overall_alert_level)
                    ? ` [${p.overall_alert_level}]`
                    : ''
                return (
                  <option key={p.id} value={String(p.id)}>
                    {p.project_code} · {p.name}
                    {alertMark}
                  </option>
                )
              })}
            </select>
          )}
          {overlayProjectId !== null && (
            <button
              type="button"
              className={`rfpm-kpi-pill is-clickable${overlayError ? ' is-error' : gapDrawerOpen ? ' is-active' : ''}`}
              onClick={() => {
                if (overlayEvidence && !overlayLoading && !overlayError) {
                  setGapDrawerOpen((v) => !v)
                }
              }}
              title={overlayError || '点击展开/收起「超时未填与字段缺口督办清单」'}
            >
              {overlayLoading
                ? '图谱加载中...'
                : overlayError
                  ? '图谱异常'
                  : overlayEvidence
                    ? `实景：${overlayEvidence.abnormal_stages.length}异常 · ${overlayEvidence.rule_alerts.length}违规 · 缺${
                        overlayEvidence.field_gap_summary?.total_gaps ?? overlayEvidence.field_gaps?.length ?? 0
                      }项${
                        (overlayEvidence.field_gap_summary?.overdue_count || 0) > 0
                          ? `（超时${overlayEvidence.field_gap_summary?.overdue_count}）`
                          : ''
                      }${
                        (overlayEvidence.project?.eac_overrun_amount || 0) > 0
                          ? ` · 超支 ${formatWan(overlayEvidence.project?.eac_overrun_amount)}`
                          : ''
                      }`
                    : '未同步'}
            </button>
          )}
          <button
            type="button"
            className="rfpm-btn"
            disabled={overlaySyncing}
            onClick={handleSyncGraph}
            title={overlayProjectId !== null ? '增量同步当前项目到 Neo4j' : '全量同步制度与数据血缘到 Neo4j'}
          >
            {overlaySyncing ? '同步中...' : '同步图谱'}
          </button>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            {catalog.summary.domain_name}（{catalog.summary.version}）
          </span>
        </div>
      </div>

      <div className="rfpm-body">
        {leftOpen && (
          <aside className="rfpm-left" aria-label="流程与对象目录">
            <div className="rfpm-left-search">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索流程 / 活动编号 / 角色 / 对象..."
              />
            </div>
            <div className="rfpm-left-scroll">
              <div className="rfpm-group-label">
                <span>项目管理 · {matchedProcs.length} 条流程</span>
              </div>
              {matchedProcs.map((p) => {
                const idx = catalog.processes.findIndex((item) => item.id === p.id) + 1
                const isActive = selectedProcessId === p.id
                return (
                  <div key={p.id} className="rfpm-nav-row">
                    <button
                      type="button"
                      className={`rfpm-nav-item${isActive ? ' is-active' : ''}`}
                      title={p.name}
                      onClick={() => openProcessFlow(p.id)}
                    >
                      <span className="rfpm-nav-name">
                        {idx}. {p.name}
                      </span>
                      <span className="rfpm-nav-meta">{p.step_count}步</span>
                    </button>
                  </div>
                )
              })}

              <button
                type="button"
                className="rfpm-group-label is-clickable"
                onClick={() => setShowObjsSidebar((v) => !v)}
              >
                <span>核心业务对象 ({matchedObjs.length})</span>
                <span>{expandObjs ? '▾' : '▸'}</span>
              </button>
              {expandObjs &&
                matchedObjs.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={`rfpm-nav-item${mode === 'objects' && selectedObjectId === o.id ? ' is-active' : ''}`}
                    onClick={() => openObject(o.id)}
                  >
                    <span className="rfpm-nav-name">{o.name}</span>
                    <span className="rfpm-nav-meta">{o.fields.length}字段</span>
                  </button>
                ))}
            </div>
          </aside>
        )}

        <div className="rfpm-stage">
          {mode === 'flow' && flowProc && (
            <div className="rfpm-flow-bar">
              <div className="rfpm-flow-bar-group">
                <span style={{ color: '#047857', fontWeight: 600 }}>上游 ({flowUpstreamPeers.length})：</span>
                {flowUpstreamPeers.length ? (
                  flowUpstreamPeers.map(([pid, name]) => (
                    <button
                      key={pid}
                      type="button"
                      className="rfpm-flow-pill is-up"
                      onClick={() => openProcessFlow(pid)}
                    >
                      ← {name}
                    </button>
                  ))
                ) : (
                  <span style={{ color: '#64748b' }}>业务起点</span>
                )}
              </div>
              <div className="rfpm-flow-bar-group">
                <span style={{ color: '#6d28d9', fontWeight: 600 }}>下游 ({flowDownstreamPeers.length})：</span>
                {flowDownstreamPeers.length ? (
                  flowDownstreamPeers.map(([pid, name]) => (
                    <button
                      key={pid}
                      type="button"
                      className="rfpm-flow-pill is-down"
                      onClick={() => openProcessFlow(pid)}
                    >
                      {name} →
                    </button>
                  ))
                ) : (
                  <span style={{ color: '#64748b' }}>终点收口</span>
                )}
              </div>
            </div>
          )}

          <ReactFlowProvider>
            <CanvasStage
              catalog={catalog}
              mode={mode}
              selectedProcessId={selectedProcessId}
              selectedHandoffIdx={selectedHandoffIdx}
              selectedStepCode={selectedStepCode}
              selectedObjectId={selectedObjectId}
              highlightedStepCodes={highlightedStepCodes}
              showEdgeLabels={showEdgeLabels}
              isZen={isZen}
              inspectorOpen={inspectorOpen}
              rightTab={rightTab}
              drawerOpen={drawerOpen}
              overlayEvidence={overlayEvidence}
              onSelectProcess={(pid) => {
                setSelectedProcessId(pid)
                setHighlightedStepCodes([])
                setRightTab('inspector')
                setInspectorOpen(Boolean(pid))
              }}
              onOpenProcessFlow={(pid) => openProcessFlow(pid)}
              onSelectHandoff={(idx) => {
                setSelectedHandoffIdx(idx)
                setHighlightedStepCodes([])
                setRightTab('inspector')
                setInspectorOpen(idx !== null)
              }}
              onSelectStep={(code) => {
                setSelectedObjectId(null)
                setSelectedStepCode(code)
                setHighlightedStepCodes([])
                setRightTab('inspector')
                setInspectorOpen(Boolean(code))
              }}
              onSelectObject={(oid) => {
                setSelectedObjectId(oid)
                setHighlightedStepCodes([])
                setRightTab('inspector')
                setInspectorOpen(Boolean(oid))
              }}
              onClearHighlight={() => setHighlightedStepCodes([])}
              onCloseInspector={() => setInspectorOpen(false)}
              onToggleEdgeLabels={() => setShowEdgeLabels((v) => !v)}
              onToggleInspector={() => {
                if (!inspectorOpen) {
                  setRightTab('inspector')
                  setInspectorOpen(true)
                } else if (rightTab !== 'inspector') {
                  setRightTab('inspector')
                } else {
                  setInspectorOpen(false)
                }
              }}
              onToggleLedger={() => {
                if (!inspectorOpen) {
                  setRightTab('ledger')
                  setInspectorOpen(true)
                } else if (rightTab !== 'ledger') {
                  setRightTab('ledger')
                } else {
                  setInspectorOpen(false)
                }
              }}
              onToggleDrawer={() => setDrawerOpen((v) => !v)}
              onToggleZen={() => setIsZen((v) => !v)}
            />
          </ReactFlowProvider>

          {mode === 'network' && drawerOpen && (
            <div className="rfpm-drawer">
              <div className="rfpm-drawer-head">
                <strong style={{ fontSize: 12.5 }}>
                  跨流程交接明细（{filteredHandoffs.length} 条{selectedProcessId ? ' · 已按聚焦流程过滤' : ''}）
                </strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div className="rfpm-tabs">
                    {(
                      [
                        ['all', `全部 (${catalog.handoffs.length})`],
                        ['bound', `已卡控 (${catalog.summary.bound_handoff_count})`],
                        ['unbound', `未卡控 (${catalog.handoffs.length - catalog.summary.bound_handoff_count})`],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={`rfpm-tab${handoffFilter === k ? ' is-active' : ''}`}
                        onClick={() => setHandoffFilter(k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="rfpm-btn is-ghost" onClick={() => setDrawerOpen(false)}>
                    收起
                  </button>
                </div>
              </div>
              <div className="rfpm-drawer-body">
                <table className="rfpm-table">
                  <thead>
                    <tr>
                      <th>上游流程</th>
                      <th>下游流程</th>
                      <th>类型</th>
                      <th>交付物 / 载荷</th>
                      <th>触发条件</th>
                      <th>本地卡控</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHandoffs.map((h, i) => (
                      <tr key={i}>
                        <td>
                          <button
                            type="button"
                            className="rfpm-link-btn"
                            onClick={() => openProcessFlow(h.source_model_id)}
                          >
                            {h.source_name}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="rfpm-link-btn"
                            onClick={() => openProcessFlow(h.target_model_id)}
                          >
                            {h.target_name}
                          </button>
                        </td>
                        <td>
                          <code>{h.kind}</code>
                        </td>
                        <td>{h.payload?.length ? h.payload.join('、') : '—'}</td>
                        <td style={{ color: '#64748b' }}>{h.condition || '—'}</td>
                        <td>
                          <span className={`rfpm-badge ${h.bound ? (h.required ? 'is-amber' : 'is-green') : ''}`}>
                            {h.bound ? (h.required ? '强制卡控' : '已绑定') : '仅同步'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {overlayEvidence && gapDrawerOpen && (
            <div className="rfpm-drawer">
              <div className="rfpm-drawer-head">
                <strong style={{ fontSize: 12.5 }}>
                  超时未填与字段缺口督办清单 · {overlayEvidence.project?.name || `#${overlayProjectId}`}（共{' '}
                  {overlayEvidence.field_gaps?.length || 0} 项
                  {(overlayEvidence.field_gap_summary?.overdue_count || 0) > 0
                    ? ` · 超时 ${overlayEvidence.field_gap_summary?.overdue_count} 项`
                    : ''}
                  ）
                </strong>
                <button type="button" className="rfpm-btn is-ghost" onClick={() => setGapDrawerOpen(false)}>
                  收起
                </button>
              </div>
              <div className="rfpm-drawer-body">
                {overlayEvidence.field_gaps && overlayEvidence.field_gaps.length > 0 ? (
                  <table className="rfpm-table">
                    <thead>
                      <tr>
                        <th>流程节点</th>
                        <th>缺口类型 / 时限</th>
                        <th>库表字段与制度附件</th>
                        <th>主责角色</th>
                        <th>缺失 / 超期事实</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overlayEvidence.field_gaps.map((gp) => (
                        <tr key={gp.uid}>
                          <td>
                            {gp.activity_code ? (
                              <button
                                type="button"
                                className="rfpm-link-btn"
                                onClick={() => {
                                  const pid = activityToProcessId.get(gp.activity_code)
                                  if (pid) openProcessFlow(pid, gp.activity_code)
                                }}
                              >
                                {gp.activity_code} {gp.activity_name || ''}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <span className={`rfpm-runtime-pill ${gp.is_overdue ? 'is-red' : 'is-amber'}`}>
                              {gp.is_overdue
                                ? `超时 ${gp.overdue_days} 天`
                                : gp.gap_type === 'empty_required_field'
                                  ? '必填空值'
                                  : '记录缺报'}
                            </span>
                          </td>
                          <td>
                            {gp.table ? (
                              <code>
                                {gp.table}
                                {gp.column ? `.${gp.column}` : ''}
                              </code>
                            ) : (
                              '—'
                            )}
                            {gp.attachments && gp.attachments.length > 0 && (
                              <span style={{ marginLeft: 6, display: 'inline-flex', gap: 3 }}>
                                {gp.attachments.map((att) => (
                                  <span key={att.no ?? att.code} className="rfpm-badge is-blue">
                                    {att.code || `附件${att.no}`}
                                  </span>
                                ))}
                              </span>
                            )}
                          </td>
                          <td>{gp.owner_role || '—'}</td>
                          <td style={{ color: '#475569' }}>
                            <strong>{gp.title}</strong>
                            {gp.fact ? `：${gp.fact}` : ''}
                          </td>
                          <td>
                            {gp.entry_hash ? (
                              <button
                                type="button"
                                className="rfpm-btn is-primary"
                                style={{ padding: '2px 8px', fontSize: 11 }}
                                onClick={() => jumpToEntry(gp.entry_hash)}
                                title={gp.entry_label || '前往补录'}
                              >
                                去补录 →
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div style={{ fontSize: 12, color: '#059669', padding: '12px 4px' }}>
                    当前项目已无超时未填或字段缺口记录。
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {inspectorOpen && (
          <aside className="rfpm-right" aria-label={rightTab === 'ledger' ? '六要素台账' : '检视器详情'}>
            <div className="rfpm-right-tabs">
              <div className="rfpm-right-tab-group" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'inspector'}
                  className={`rfpm-right-tab${rightTab === 'inspector' ? ' is-active' : ''}`}
                  onClick={() => setRightTab('inspector')}
                >
                  详情检视
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'ledger'}
                  className={`rfpm-right-tab${rightTab === 'ledger' ? ' is-active' : ''}`}
                  onClick={() => setRightTab('ledger')}
                >
                  六要素台账
                </button>
              </div>
              <button
                type="button"
                className="rfpm-btn is-ghost"
                style={{ padding: '2px 6px' }}
                onClick={() => setInspectorOpen(false)}
                title="收起面板"
              >
                ✕
              </button>
            </div>

            {rightTab === 'inspector' ? (
              <>
                <div className="rfpm-inspector-head">
                  <span className="rfpm-inspector-title" title={inspector.title}>
                    {inspector.title}
                  </span>
                  <span className="rfpm-badge is-blue">{inspector.badge}</span>
                </div>
                <div className="rfpm-inspector-body">{inspector.content}</div>
              </>
            ) : (
              <div className="rfpm-ledger-wrap">
                <div className="rfpm-ledger-top">
                  <div className="rfpm-ledger-title-row">
                    <div>
                      <div className="rfpm-ledger-heading">
                        {ledgerKind === 'all' ? '六要素语义台账' : LEDGER_META[ledgerKind].label}
                      </div>
                      <div className="rfpm-ledger-sub">
                        {mode === 'flow' && ledgerScope === 'current' && flowProc
                          ? `当前流程：${flowProc.name}`
                          : `全局域：${catalog.summary.domain_name}`}
                      </div>
                    </div>
                    {mode === 'flow' && (
                      <div className="rfpm-tabs" style={{ padding: 2 }}>
                        <button
                          type="button"
                          className={`rfpm-tab${ledgerScope === 'current' ? ' is-active' : ''}`}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                          onClick={() => setLedgerScope('current')}
                        >
                          本流程
                        </button>
                        <button
                          type="button"
                          className={`rfpm-tab${ledgerScope === 'all' ? ' is-active' : ''}`}
                          style={{ padding: '3px 7px', fontSize: 11 }}
                          onClick={() => setLedgerScope('all')}
                        >
                          全局
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rfpm-ledger-search">
                    <input
                      type="search"
                      value={ledgerQuery}
                      onChange={(e) => setLedgerQuery(e.target.value)}
                      placeholder="搜索概念名称 / 规则 / 状态..."
                    />
                  </div>

                  <div className="rfpm-ledger-pills">
                    <button
                      type="button"
                      className={`rfpm-ledger-pill${ledgerKind === 'all' ? ' is-active' : ''}`}
                      onClick={() => setLedgerKind('all')}
                    >
                      全部 <span>{ledgerData.counts.all}</span>
                    </button>
                    {(Object.keys(LEDGER_META) as Exclude<LedgerKind, 'all'>[]).map((k) => {
                      const m = LEDGER_META[k]
                      return (
                        <button
                          key={k}
                          type="button"
                          className={`rfpm-ledger-pill${ledgerKind === k ? ' is-active' : ''}`}
                          onClick={() => setLedgerKind(k)}
                        >
                          <i className="rfpm-ledger-dot" style={{ background: m.color }} />
                          {m.label} <span>{ledgerData.counts[k]}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="rfpm-ledger-list">
                  {filteredLedgerItems.length ? (
                    filteredLedgerItems.map((it) => {
                      const meta = LEDGER_META[it.kind]
                      return (
                        <div
                          key={it.id}
                          className="rfpm-ledger-card"
                          style={{ borderLeftColor: meta.color }}
                          onClick={() => {
                            if (it.kind === 'action' && it.stepCodes[0]) {
                              if (it.processId && (mode !== 'flow' || flowProc?.id !== it.processId)) {
                                openProcessFlow(it.processId, it.stepCodes[0])
                              } else {
                                setSelectedObjectId(null)
                                setSelectedStepCode(it.stepCodes[0])
                                setHighlightedStepCodes([])
                                setRightTab('inspector')
                              }
                              return
                            }
                            if (mode === 'flow' && it.stepCodes.length > 0) {
                              setSelectedStepCode(null)
                              setHighlightedStepCodes(it.stepCodes)
                            } else if (it.kind === 'object' && it.objectId) {
                              openObject(it.objectId)
                            } else if (it.processId) {
                              openProcessFlow(it.processId, it.stepCodes[0])
                            }
                          }}
                        >
                          <div className="rfpm-ledger-card-top">
                            <span className="rfpm-ledger-card-title">{it.title}</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              {it.runtimeTag && (
                                <span className={`rfpm-runtime-pill is-${it.runtimeTag.tone}`}>
                                  {it.runtimeTag.label}
                                </span>
                              )}
                              <span
                                className="rfpm-ledger-tag"
                                style={{ background: `${meta.color}16`, color: meta.color }}
                              >
                                {it.badge}
                              </span>
                            </span>
                          </div>
                          <div className="rfpm-ledger-card-meta">
                            <span style={{ color: meta.color, fontWeight: 600 }}>{meta.label}</span>
                            <span>{it.meta}</span>
                          </div>
                          {it.kind === 'object' && ((it.attachments && it.attachments.length > 0) || (it.tables && it.tables.length > 0)) && (
                            <div className="rfpm-ledger-lineage">
                              {it.attachments?.map((ac) => (
                                <span key={ac} className="rfpm-badge is-blue">
                                  {ac}
                                </span>
                              ))}
                              {it.tables?.map((tbl) => (
                                <span key={tbl} className="rfpm-badge">
                                  {tbl}
                                </span>
                              ))}
                            </div>
                          )}
                          {it.kind === 'object' && it.objectId && (
                            <div className="rfpm-ledger-card-actions">
                              <button
                                type="button"
                                className="rfpm-link-btn"
                                style={{ fontSize: 11.5 }}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openObject(it.objectId!)
                                }}
                              >
                                查看对象图谱与字段 →
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })
                  ) : (
                    <div style={{ fontSize: 12, color: '#64748b', padding: '16px 4px', textAlign: 'center' }}>
                      未找到匹配的要素条目
                    </div>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
