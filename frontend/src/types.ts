export type KickoffDimension =
  | 'deliverables'
  | 'feature_scope'
  | 'timeline'
  | 'content_owner'
  | 'technical_constraints'
  | 'definition_of_done'

export type Priority = 'P1' | 'P2' | 'P3'

export interface SampleRequest {
  id: string
  label: string
  channel: string
  text: string
}

export interface HealthResponse {
  status: string
  stateless: boolean
  gemini_configured: boolean
  primary_model: string
  fallback_model: string
}

export interface HighlightSpan {
  start: number
  end: number
  kind: 'confirmed' | 'unclear'
  item_id: string
  quote: string
}

export interface VerifiedConfirmedItem {
  id: string
  dimension: KickoffDimension
  dimension_label: string
  claim: string
  source_quote: string
  start: number
  end: number
}

export interface VerifiedUnclearItem {
  id: string
  term: string
  source_quote: string
  risk_reason: string
  source: 'llm' | 'deterministic_scanner'
  start: number
  end: number
}

export interface MissingDecision {
  dimension: KickoffDimension
  dimension_label: string
  priority: Priority
  reason: string
}

export interface PrioritizedQuestion {
  id: string
  priority: Priority
  dimension: KickoffDimension
  dimension_label: string
  question: string
  why_it_matters: string
}

export interface BriefField {
  dimension: KickoffDimension
  label: string
  status: 'Confirmed' | 'To be confirmed'
  value: string
  source_quotes: string[]
}

export interface DeliverableItem {
  id: string
  text: string
  status: 'Confirmed' | 'To be confirmed'
  source_quote?: string | null
}

export interface AnalyzeResponse {
  processed_request: string
  redacted_count: number
  project_summary: string
  readiness_score: number
  confirmed_dimensions_count: number
  total_dimensions_count: number
  blocked_assumptions_count: number
  blocked_assumptions: string[]
  highlights: HighlightSpan[]
  confirmed_items: VerifiedConfirmedItem[]
  unclear_items: VerifiedUnclearItem[]
  missing_decisions: MissingDecision[]
  brief_fields: BriefField[]
  deliverables_checklist: DeliverableItem[]
  prioritized_questions: PrioritizedQuestion[]
  copy_brief_markdown: string
  copy_questions_text: string
  model_used: string
}
