export interface CatalogSummary {
  domain_name: string
  version: string
  object_count: number
  relationship_count: number
  rule_count: number
  process_count: number
  step_count: number
  handoff_count: number
  bound_handoff_count: number
}

export interface CatalogField {
  key: string
  type?: string
  required?: boolean
  options?: string[]
}

export interface CatalogObjectRef {
  id: string
  name: string
}

export interface CatalogStepRef {
  process_id: string
  process_name: string
  code: string
  name: string
}

export interface CatalogObject {
  id: string
  name: string
  primary_table?: string
  tables: { table: string; role?: string }[]
  fields: CatalogField[]
  rule_ids: string[]
  producers: CatalogStepRef[]
  consumers: CatalogStepRef[]
  degree: number
}

export interface CatalogRelationship {
  source: string
  source_name: string
  target: string
  target_name: string
  type: string
}

export interface CatalogRule {
  id: string
  name: string
  expression?: string
  executable?: boolean
  citation?: string
  mandatory?: boolean
}

export interface CatalogDecision {
  key: string
  label?: string
  options?: string[]
}

export interface CatalogStep {
  code: string
  name: string
  primary_role: string
  co_roles: string[]
  trigger?: string
  outcome?: string
  inputs: CatalogObjectRef[]
  outputs: CatalogObjectRef[]
  rule_ids: string[]
  decisions?: CatalogDecision[]
  lane_index: number
  col_index: number
}

export interface CatalogRoute {
  source: string
  target: string
  kind?: string
  condition?: string
}

export interface CatalogExternalHandoff {
  activity?: string
  target_model_id: string
  target_name: string
  kind?: string
  payload?: string[]
  condition?: string
}

export interface CatalogProcess {
  id: string
  name: string
  version: string
  step_count: number
  route_count: number
  outgoing_count: number
  incoming_count: number
  lanes: string[]
  column_count: number
  nodes: CatalogStep[]
  routes: CatalogRoute[]
  external_handoffs?: CatalogExternalHandoff[]
}

export interface CatalogHandoff {
  source_model_id: string
  source_name: string
  target_model_id: string
  target_name: string
  kind: string
  payload?: string[]
  condition?: string
  bound?: boolean
  required?: boolean
  binding_source?: string
  binding_target?: string
}

export interface CatalogData {
  summary: CatalogSummary
  objects: CatalogObject[]
  relationships: CatalogRelationship[]
  rules: CatalogRule[]
  processes: CatalogProcess[]
  handoffs: CatalogHandoff[]
}

export interface ProjectListItem {
  id: number
  project_code: string
  name: string
  branch: string
  project_manager: string
  status: string
  overall_alert_level?: string
  eac_overrun_pct?: number
}

export interface GraphStageState {
  activity_code: string
  state: string
  status: string
  color: string
  missing_count: number
  inversion_count: number
  alert_count: number
}

export interface GraphCostAttribution {
  code?: string
  group?: string
  category?: string
  budget?: number
  actual?: number
  variance?: number
  variance_pct?: number
  is_overrun?: boolean
  budget_missing?: boolean
  activity_code?: string
  activity_name?: string
  owner_role?: string
  process_name?: string
  governed_rules?: { id: string; name: string; citation?: string }[]
}

export interface GraphRuleAlert {
  title?: string
  risk_kind?: string
  alert_level?: string
  fact?: string
  policy_clause?: string
  activity_code?: string
  activity_name?: string
  rule_id?: string
  rule_name?: string
  rule_citation?: string
}

export interface GraphChangeRiskEvent {
  record_type?: string
  category?: string
  alert_level?: string
  title?: string
  description?: string
  impact_budget_delta?: number
  impact_days_delta?: number
  approval_status?: string
  rectification_plan?: string
  owner?: string
  due_date?: string
  activity_code?: string
  activity_name?: string
  process_name?: string
}

export interface GraphFieldLineageItem {
  table: string
  column: string
  is_constant?: boolean
  semantic_field: string
  field_type?: string
  required?: boolean
  where_filter?: string
  object_id?: string
  object_name?: string
  activity_code?: string
  activity_name?: string
  attachments?: { no?: number; code?: string; name?: string }[] | string[]
  producer_activities?: { code: string; name: string; role?: string; process?: string }[]
  consumer_activities?: { code: string; name: string; role?: string; process?: string }[]
  governed_rules?: { id?: string; name: string; citation?: string }[]
}

export interface GraphAttachmentItem {
  no: number
  code: string
  name: string
  summary?: string
  object_names?: string[]
  db_tables?: string[]
  field_count?: number
  fields?: { table: string; column: string; semantic_field: string; required?: boolean; object_name?: string }[]
  required_by_activities?: { code: string; name: string; role?: string; process?: string }[]
  governed_rules?: { id?: string; name: string; citation?: string }[]
}

export interface GraphFieldGap {
  uid: string
  project_id: number
  project_code?: string
  project_name?: string
  activity_code: string
  activity_name?: string
  owner_role: string
  gap_type: string
  severity: string
  is_overdue: boolean
  overdue_days: number
  due_date?: string
  title: string
  fact?: string
  policy_clause?: string
  object_name?: string
  table?: string
  column?: string
  semantic_field?: string
  attachments?: { no?: number; code?: string; name?: string }[]
  entry_hash?: string
  entry_label?: string
}

export interface ProjectSemanticEvidence {
  source: string
  project?: {
    id: number
    project_code?: string
    name?: string
    branch?: string
    project_manager?: string
    overall_alert_level?: string
    contract_amount?: number
    target_cost?: number
    eac_cost?: number
    eac_overrun_amount?: number
    eac_overrun_pct?: number
    estimated_gross_profit?: number
    estimated_margin_rate?: number
    overdue_amount?: number
    top_overrun_category?: string
    is_loss?: boolean
  }
  cost_attributions: GraphCostAttribution[]
  rule_alerts: GraphRuleAlert[]
  change_risk_events: GraphChangeRiskEvent[]
  abnormal_stages: {
    activity_code: string
    activity_name?: string
    state?: string
    status?: string
    color?: string
    missing_count?: number
    inversion_count?: number
    triggered_alerts?: { title?: string; alert_level?: string; fact?: string; policy_clause?: string }[]
  }[]
  field_gaps?: GraphFieldGap[]
  field_gap_summary?: {
    total_gaps: number
    overdue_count: number
    missing_record_count: number
    empty_field_count: number
  }
  stage_states?: GraphStageState[]
  downstream_impacts?: {
    seed_activities?: string[]
    intra_process_impacts?: { seed_code?: string; target_code?: string; target_name?: string; route_kind?: string; condition?: string }[]
    cross_process_handoffs?: { activity_code?: string; activity_name?: string; target_process?: string; condition?: string }[]
  }
  related_field_lineage?: GraphFieldLineageItem[]
}
