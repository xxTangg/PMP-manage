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
} from './types'

type ViewMode = 'network' | 'flow' | 'objects'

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
      className={`rfpm-terminal ${data.kind === 'start' ? 'is-start' : 'is-end'}`}
      style={{ opacity: data.dim ? 0.25 : 1 }}
    >
      <Handle
        id="in"
        type="target"
        position={isTB ? Position.Top : Position.Left}
        className="rfpm-handle"
      />
      <span className="rfpm-terminal-dot" />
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
  handoffs: { target_model_id: string; target_name: string }[]
  onOpenProcess: (pid: string) => void
  dim?: boolean
}
type StepFlowNode = Node<StepNodeData, 'step'>

function StepCard({ data, selected }: NodeProps<StepFlowNode>) {
  const { step, color, handoffs, onOpenProcess, dim } = data
  return (
    <div
      className={`rfpm-card${selected ? ' is-selected' : ''}`}
      style={{ borderColor: color, opacity: dim ? 0.22 : 1 }}
    >
      <Handle id="in" type="target" position={Position.Left} className="rfpm-handle" />
      <div className="rfpm-card-head" style={{ background: color }}>
        <span className="rfpm-card-head-left">
          <span className="rfpm-card-pill">{step.code}</span>
          <span title={step.primary_role}>{step.primary_role}</span>
        </span>
        {step.rule_ids.length > 0 && <span className="rfpm-card-pill">{step.rule_ids.length}规则</span>}
      </div>
      <div className="rfpm-card-body">
        <div className="rfpm-card-title" title={step.name}>
          {step.name}
        </div>
        <div className="rfpm-card-meta">
          <span>
            输入 {step.inputs.length} · 输出 {step.outputs.length}
          </span>
          {step.co_roles.length > 0 && <span title={step.co_roles.join('、')}>协同 {step.co_roles.length}</span>}
        </div>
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
      </div>
      <Handle id="out" type="source" position={Position.Right} className="rfpm-handle" />
    </div>
  )
}

type LaneNodeData = { label: string; alt?: boolean }
type LaneFlowNode = Node<LaneNodeData, 'lane'>

function LaneBand({ data }: NodeProps<LaneFlowNode>) {
  return (
    <div className={`rfpm-lane-band${data.alt ? ' is-alt' : ''}`}>
      <div className="rfpm-lane-label">{data.label}</div>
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

function SmartFlowEdge(props: EdgeProps<SmartEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, markerEnd } = props
  const lane = data?.lane
  const [path, labelX, labelY] = lane
    ? [lanePath(sourceX, sourceY, targetX, targetY, lane.x), lane.x, lane.labelY]
    : getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        borderRadius: 10,
      })

  const color = data?.color || '#64748b'
  const isDim = Boolean(data?.dim)
  const showLabel = Boolean(data?.label && (data?.showLabel || selected))

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected ? 3 : isDim ? 1.2 : 1.9,
          strokeDasharray: data?.dashed ? '6 4' : undefined,
          opacity: isDim ? 0.16 : 1,
        }}
      />
      {showLabel && (
        <EdgeLabelRenderer>
          <div
            className={`rfpm-edge-label${selected ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}`}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              borderColor: color,
              color: selected ? color : '#334155',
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
  showEdgeLabels: boolean
  isZen: boolean
  inspectorOpen: boolean
  drawerOpen: boolean
  onSelectProcess: (pid: string | null) => void
  onOpenProcessFlow: (pid: string) => void
  onSelectHandoff: (idx: number | null) => void
  onSelectStep: (code: string | null) => void
  onSelectObject: (oid: string | null) => void
  onToggleEdgeLabels: () => void
  onToggleInspector: () => void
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
    showEdgeLabels,
    isZen,
    inspectorOpen,
    drawerOpen,
    onSelectProcess,
    onOpenProcessFlow,
    onSelectHandoff,
    onSelectStep,
    onSelectObject,
    onToggleEdgeLabels,
    onToggleInspector,
    onToggleDrawer,
    onToggleZen,
  } = props

  const rf = useReactFlow()
  const wrapRef = useRef<HTMLDivElement>(null)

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
      const LANE_LABEL_W = 116
      const PORTAL_W = 192
      const PORTAL_H = 74
      const PORTAL_GAP = 16
      const TERM_W = 92
      const TERM_H = 38
      const NODE_W = 204
      const NODE_H = 88
      const COL_GAP = 64
      const ROW_GAP = 26
      const STACK_GAP = 14
      const HANDOFF_EXTRA = 22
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

      const laneHeights = activeProcess.lanes.map((_r, rowIdx) => {
        let maxH = NODE_H
        for (let col = 0; col < activeProcess.column_count; col++) {
          const list = cellNodes.get(`${rowIdx}:${col}`) || []
          if (!list.length) continue
          let total = 0
          list.forEach((n, idx) => {
            const extra = (handoffsByCode.get(n.code)?.length || 0) > 0 ? HANDOFF_EXTRA : 0
            total += NODE_H + extra + (idx > 0 ? STACK_GAP : 0)
          })
          if (total > maxH) maxH = total
        }
        return maxH + 34
      })

      const hasUpstream = upstreamByProc.size > 0
      const UP_X = 20
      const LANE_X = hasUpstream ? UP_X + PORTAL_W + 64 : 20
      const START_X = LANE_X + LANE_LABEL_W + 24
      const STEPS_X = START_X + TERM_W + 54
      const STEPS_W =
        activeProcess.column_count * NODE_W + Math.max(0, activeProcess.column_count - 1) * COL_GAP
      const END_X = STEPS_X + STEPS_W + 54
      const LANE_W = END_X + TERM_W + 28 - LANE_X
      const DOWN_X = LANE_X + LANE_W + 64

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
          data: { label: role, alt: idx % 2 === 1 },
        }
      })

      const totalFlowHeight = Math.max(120, cursorY - ROW_GAP - PAD_TOP)
      const midY = PAD_TOP + totalFlowHeight / 2

      const focusSteps = new Set<string>()
      const focusEdges = new Set<string>()
      const hasFocus = Boolean(selectedStepCode)
      if (selectedStepCode) {
        focusSteps.add(selectedStepCode)
        activeProcess.routes.forEach((r, idx) => {
          if (r.source === selectedStepCode || r.target === selectedStepCode) {
            focusEdges.add(`r-${idx}`)
            focusSteps.add(r.source)
            focusSteps.add(r.target)
          }
        })
      }

      const stepNodes: StepFlowNode[] = []
      const stepCenterY = new Map<string, number>()
      for (let rowIdx = 0; rowIdx < activeProcess.lanes.length; rowIdx++) {
        for (let colIdx = 0; colIdx < activeProcess.column_count; colIdx++) {
          const list = cellNodes.get(`${rowIdx}:${colIdx}`) || []
          let y = laneTops[rowIdx] + 17
          const x = STEPS_X + colIdx * (NODE_W + COL_GAP)
          for (const step of list) {
            const hs = handoffsByCode.get(step.code) || []
            const h = NODE_H + (hs.length > 0 ? HANDOFF_EXTRA : 0)
            stepCenterY.set(step.code, y + h / 2)
            stepNodes.push({
              id: step.code,
              type: 'step',
              position: { x, y },
              style: { width: NODE_W, height: h },
              selected: step.code === selectedStepCode,
              data: {
                step,
                color: ROLE_COLORS[rowIdx % ROLE_COLORS.length],
                handoffs: hs,
                onOpenProcess: onOpenProcessFlow,
                dim: hasFocus && !focusSteps.has(step.code),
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
          dim: hasFocus && selectedStepCode !== code,
        },
      }))

      const routeEdges: SmartEdge[] = activeProcess.routes.map((r, idx) => {
        const eid = `r-${idx}`
        const isReturn = r.kind === 'return' || r.kind === 'withdraw'
        const color = isReturn ? '#d97706' : '#2563eb'
        const isDim = hasFocus && !focusEdges.has(eid)
        return {
          id: eid,
          source: r.source,
          target: r.target,
          sourceHandle: 'out',
          targetHandle: 'in',
          type: 'smart',
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
          data: {
            label: r.condition || '',
            color,
            dashed: isReturn,
            dim: isDim,
            showLabel: Boolean(r.condition && (showEdgeLabels || !isDim)),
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
          dim: hasFocus && selectedStepCode !== code,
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
    mode,
    activeProcess,
    selectedProcessId,
    selectedHandoffIdx,
    selectedStepCode,
    selectedObjectId,
    showEdgeLabels,
    onOpenProcessFlow,
  ])

  const fitCanvas = useCallback(() => {
    rf.fitView({ padding: 0.14, duration: 280 })
  }, [rf])

  useEffect(() => {
    const t = window.setTimeout(fitCanvas, 60)
    return () => window.clearTimeout(t)
  }, [mode, activeProcess?.id, isZen, inspectorOpen, drawerOpen, fitCanvas])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    let t = 0
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t)
      t = window.setTimeout(fitCanvas, 200)
    })
    ro.observe(el)
    return () => {
      window.clearTimeout(t)
      ro.disconnect()
    }
  }, [fitCanvas])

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
    } else if (mode === 'objects' && selectedObjectId) {
      return catalog.objects.find((o) => o.id === selectedObjectId)?.name || null
    }
    return null
  }, [mode, catalog, activeProcess, selectedProcessId, selectedHandoffIdx, selectedStepCode, selectedObjectId])

  const clearSelection = () => {
    if (mode === 'network') {
      onSelectProcess(null)
      onSelectHandoff(null)
    } else if (mode === 'flow') {
      onSelectStep(null)
    } else {
      onSelectObject(null)
    }
  }

  return (
    <div className="rfpm-canvas-wrap" ref={wrapRef}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={(_e, n) => {
          if (n.type === 'lane' || n.type === 'terminal' || n.type === 'portal') return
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
              className={`rfpm-btn${inspectorOpen ? ' is-active' : ' is-ghost'}`}
              onClick={onToggleInspector}
            >
              详情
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

export function ProcessMapApp({ catalog }: { catalog: CatalogData }) {
  const [mode, setMode] = useState<ViewMode>('network')
  const [leftOpen, setLeftOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isZen, setIsZen] = useState(false)
  const [showEdgeLabels, setShowEdgeLabels] = useState(false)
  const [showObjsSidebar, setShowObjsSidebar] = useState(false)
  const [query, setQuery] = useState('')
  const [handoffFilter, setHandoffFilter] = useState<'all' | 'bound' | 'unbound'>('all')

  const [selectedProcessId, setSelectedProcessId] = useState<string | null>(null)
  const [selectedHandoffIdx, setSelectedHandoffIdx] = useState<number | null>(null)
  const [selectedStepCode, setSelectedStepCode] = useState<string | null>(null)
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null)

  const rulesById = useMemo(() => new Map<string, CatalogRule>(catalog.rules.map((r) => [r.id, r])), [catalog.rules])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isZen) setIsZen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isZen])

  const openProcessFlow = useCallback((pid: string, stepCode?: string) => {
    setSelectedProcessId(pid)
    setSelectedStepCode(stepCode || null)
    setSelectedHandoffIdx(null)
    setMode('flow')
    setInspectorOpen(Boolean(stepCode))
  }, [])

  const openObject = useCallback((oid: string) => {
    setSelectedObjectId(oid)
    setMode('objects')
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

    if (mode === 'flow') {
      if (!activeStep || !flowProc) {
        return {
          title: flowProc?.name || '流程活动详情',
          badge: `${flowProc?.step_count || 0} 步`,
          content: <div className="rfpm-kv">点击画布中任意活动节点，查看主责/协同角色、输入输出对象与制度规则。</div>,
        }
      }
      const stepRules = activeStep.rule_ids.map((rid) => rulesById.get(rid)).filter(Boolean) as CatalogRule[]
      const stepHandoffs = (flowProc.external_handoffs || []).filter((h) => h.activity === activeStep.code)
      return {
        title: `${activeStep.code} · ${activeStep.name}`,
        badge: activeStep.primary_role,
        content: (
          <>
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
          </div>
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
    <div className={`rfpm-shell${isZen ? ' is-zen' : ''}`}>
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
            {(
              [
                ['network', '流程交互网络'],
                ['flow', '单流程泳道图'],
                ['objects', '领域对象图谱'],
              ] as [ViewMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                className={`rfpm-tab${mode === m ? ' is-active' : ''}`}
                onClick={() => {
                  setMode(m)
                  if (m === 'flow' && !selectedProcessId && catalog.processes[0]) {
                    setSelectedProcessId(catalog.processes[0].id)
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="rfpm-kpi-pill">
            {catalog.summary.process_count} 流程 · {catalog.summary.step_count} 活动 · {catalog.summary.handoff_count} 交接 ·{' '}
            {catalog.summary.object_count} 对象
          </span>
        </div>

        <div className="rfpm-topbar-group">
          <span style={{ fontSize: 12, color: '#64748b' }}>
            {catalog.summary.domain_name}（{catalog.summary.version} · 本地自包含）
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
              <button
                type="button"
                className={`rfpm-nav-item${mode === 'network' && !selectedProcessId ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('network')
                  setSelectedProcessId(null)
                  setSelectedHandoffIdx(null)
                  setInspectorOpen(false)
                }}
              >
                <span className="rfpm-nav-name">全景交互网络</span>
                <span className="rfpm-nav-meta">
                  {catalog.summary.process_count}流·{catalog.summary.handoff_count}交接
                </span>
              </button>

              <div className="rfpm-group-label">
                <span>项目管理 · {matchedProcs.length} 条流程</span>
              </div>
              {matchedProcs.map((p) => {
                const idx = catalog.processes.findIndex((item) => item.id === p.id) + 1
                const isActive = (mode === 'network' || mode === 'flow') && selectedProcessId === p.id
                return (
                  <div key={p.id} className="rfpm-nav-row">
                    <button
                      type="button"
                      className={`rfpm-nav-item${isActive ? ' is-active' : ''}`}
                      title={`${p.name}（双击进入泳道图）`}
                      onClick={() => {
                        if (mode === 'flow') {
                          setSelectedProcessId(p.id)
                          setSelectedStepCode(null)
                        } else {
                          setMode('network')
                          const next = selectedProcessId === p.id ? null : p.id
                          setSelectedProcessId(next)
                          setSelectedHandoffIdx(null)
                          setInspectorOpen(Boolean(next))
                        }
                      }}
                      onDoubleClick={() => openProcessFlow(p.id)}
                    >
                      <span className="rfpm-nav-name">
                        {idx}. {p.name}
                      </span>
                      <span className="rfpm-nav-meta">{p.step_count}步</span>
                    </button>
                    <button
                      type="button"
                      className="rfpm-nav-lane-btn"
                      title="打开角色泳道图"
                      onClick={() => openProcessFlow(p.id)}
                    >
                      泳道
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
              showEdgeLabels={showEdgeLabels}
              isZen={isZen}
              inspectorOpen={inspectorOpen}
              drawerOpen={drawerOpen}
              onSelectProcess={(pid) => {
                setSelectedProcessId(pid)
                setInspectorOpen(Boolean(pid))
              }}
              onOpenProcessFlow={(pid) => openProcessFlow(pid)}
              onSelectHandoff={(idx) => {
                setSelectedHandoffIdx(idx)
                setInspectorOpen(idx !== null)
              }}
              onSelectStep={(code) => {
                setSelectedStepCode(code)
                setInspectorOpen(Boolean(code))
              }}
              onSelectObject={(oid) => {
                setSelectedObjectId(oid)
                setInspectorOpen(Boolean(oid))
              }}
              onToggleEdgeLabels={() => setShowEdgeLabels((v) => !v)}
              onToggleInspector={() => setInspectorOpen((v) => !v)}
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
        </div>

        {inspectorOpen && (
          <aside className="rfpm-right" aria-label="检视器详情">
            <div className="rfpm-inspector-head">
              <span className="rfpm-inspector-title" title={inspector.title}>
                {inspector.title}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <span className="rfpm-badge is-blue">{inspector.badge}</span>
                <button
                  type="button"
                  className="rfpm-btn is-ghost"
                  style={{ padding: '2px 6px' }}
                  onClick={() => setInspectorOpen(false)}
                  title="收起详情"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="rfpm-inspector-body">{inspector.content}</div>
          </aside>
        )}
      </div>
    </div>
  )
}
