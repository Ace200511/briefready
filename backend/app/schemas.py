from enum import Enum
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class KickoffDimension(str, Enum):
    DELIVERABLES = "deliverables"
    FEATURE_SCOPE = "feature_scope"
    TIMELINE = "timeline"
    CONTENT_OWNER = "content_owner"
    TECHNICAL_CONSTRAINTS = "technical_constraints"
    DEFINITION_OF_DONE = "definition_of_done"


DIMENSION_LABELS: dict[KickoffDimension, str] = {
    KickoffDimension.DELIVERABLES: "Deliverables",
    KickoffDimension.FEATURE_SCOPE: "Feature Scope",
    KickoffDimension.TIMELINE: "Timeline & Deadlines",
    KickoffDimension.CONTENT_OWNER: "Content & Asset Ownership",
    KickoffDimension.TECHNICAL_CONSTRAINTS: "Technical Constraints & Hosting",
    KickoffDimension.DEFINITION_OF_DONE: "Definition of Done & Acceptance Criteria",
}

DIMENSION_PRIORITY: dict[KickoffDimension, Literal["P1", "P2", "P3"]] = {
    KickoffDimension.DELIVERABLES: "P1",
    KickoffDimension.FEATURE_SCOPE: "P1",
    KickoffDimension.TIMELINE: "P2",
    KickoffDimension.DEFINITION_OF_DONE: "P2",
    KickoffDimension.CONTENT_OWNER: "P3",
    KickoffDimension.TECHNICAL_CONSTRAINTS: "P3",
}


# ---------- Stage 1: Flat Raw LLM Extraction Schema ----------

class RawConfirmedItem(BaseModel):
    dimension: KickoffDimension
    claim: str = Field(..., description="Concise factual requirement explicitly stated by the client.")
    source_quote: str = Field(..., description="Exact verbatim substring copied from the client request.")


class RawUnclearItem(BaseModel):
    term: str = Field(..., description="Ambiguous or subjective phrase from the client request.")
    source_quote: str = Field(..., description="Exact verbatim substring containing the ambiguous phrase.")
    risk_reason: str = Field(..., description="Why this wording creates delivery or scope risk.")


class RawMissingDecision(BaseModel):
    dimension: KickoffDimension
    reason: str = Field(..., description="What specific decision is missing.")


class RawQuestion(BaseModel):
    dimension: KickoffDimension
    question: str = Field(..., description="Polite, concrete question to resolve a gap or unclear phrase.")
    why_it_matters: str = Field(..., description="Short delivery-risk justification.")


class RawExtractionResult(BaseModel):
    project_summary: str = Field(..., description="One-sentence neutral summary using ONLY stated facts.")
    confirmed_items: List[RawConfirmedItem] = Field(default_factory=list)
    unclear_items: List[RawUnclearItem] = Field(default_factory=list)
    missing_decisions: List[RawMissingDecision] = Field(default_factory=list)
    suggested_questions: List[RawQuestion] = Field(default_factory=list)


# ---------- Stage 2 & 3: Verified API Contract ----------

class AnalyzeRequest(BaseModel):
    raw_request: str = Field(..., min_length=10, max_length=6000)
    redact_contacts: bool = Field(default=False)


class HighlightSpan(BaseModel):
    start: int
    end: int
    kind: Literal["confirmed", "unclear"]
    item_id: str
    quote: str


class VerifiedConfirmedItem(BaseModel):
    id: str
    dimension: KickoffDimension
    dimension_label: str
    claim: str
    source_quote: str
    start: int
    end: int


class VerifiedUnclearItem(BaseModel):
    id: str
    term: str
    source_quote: str
    risk_reason: str
    source: Literal["llm", "deterministic_scanner"]
    start: int
    end: int


class MissingDecision(BaseModel):
    dimension: KickoffDimension
    dimension_label: str
    priority: Literal["P1", "P2", "P3"]
    reason: str


class PrioritizedQuestion(BaseModel):
    id: str
    priority: Literal["P1", "P2", "P3"]
    dimension: KickoffDimension
    dimension_label: str
    question: str
    why_it_matters: str


class BriefField(BaseModel):
    dimension: KickoffDimension
    label: str
    status: Literal["Confirmed", "To be confirmed"]
    value: str
    source_quotes: List[str] = Field(default_factory=list)


class DeliverableItem(BaseModel):
    id: str
    text: str
    status: Literal["Confirmed", "To be confirmed"]
    source_quote: Optional[str] = None


class AnalyzeResponse(BaseModel):
    processed_request: str
    redacted_count: int
    project_summary: str
    readiness_score: int
    confirmed_dimensions_count: int
    total_dimensions_count: int = 6
    blocked_assumptions_count: int
    blocked_assumptions: List[str] = Field(default_factory=list)
    highlights: List[HighlightSpan]
    confirmed_items: List[VerifiedConfirmedItem]
    unclear_items: List[VerifiedUnclearItem]
    missing_decisions: List[MissingDecision]
    brief_fields: List[BriefField]
    deliverables_checklist: List[DeliverableItem]
    prioritized_questions: List[PrioritizedQuestion]
    copy_brief_markdown: str
    copy_questions_text: str
    model_used: str