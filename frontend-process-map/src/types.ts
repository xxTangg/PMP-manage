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
