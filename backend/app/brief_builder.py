from typing import List

from app.schemas import (
    AnalyzeResponse,
    BriefField,
    DeliverableItem,
    DIMENSION_LABELS,
    DIMENSION_PRIORITY,
    KickoffDimension,
    PrioritizedQuestion,
    RawExtractionResult,
)
from app.verifier import VerificationOutput

DEFAULT_DIMENSION_QUESTIONS: dict[KickoffDimension, tuple[str, str]] = {
    KickoffDimension.DELIVERABLES: (
        "Could you list the exact deliverables you expect at handover (e.g., specific pages, screens, or files)?",
        "Prevents scope mismatch on what constitutes a complete delivery.",
    ),
    KickoffDimension.FEATURE_SCOPE: (
        "Which specific features must be included in this first version, and is anything explicitly out of scope?",
        "Locks core functionality so we do not build the wrong features or miss blockers.",
    ),
    KickoffDimension.TIMELINE: (
        "What is your target launch date, and are there any intermediate review milestones we should plan around?",
        "Required to confirm feasibility and schedule design/dev checkpoints.",
    ),
    KickoffDimension.DEFINITION_OF_DONE: (
        "How will we confirm the project is ready for sign-off (e.g., test cases, responsive checks, or stakeholder review)?",
        "Aligns both sides on objective acceptance criteria before work begins.",
    ),
    KickoffDimension.CONTENT_OWNER: (
        "Who will supply the final copy, logos, images, or sample data—and when will those assets be ready?",
        "Missing client assets are one of the most common causes of launch delays.",
    ),
    KickoffDimension.TECHNICAL_CONSTRAINTS: (
        "Do you have any preferred tech stack, hosting platform, CMS, or third-party integrations we need to follow?",
        "Avoids rework from incompatible infrastructure or platform restrictions.",
    ),
}


def build_response(
    processed_request: str,
    redacted_count: int,
    raw: RawExtractionResult,
    verified: VerificationOutput,
    model_used: str,
    max_questions: int = 7,
) -> AnalyzeResponse:
    # 1. Build confirmed-only brief fields across all 6 dimensions
    brief_fields: List[BriefField] = []
    for dim in KickoffDimension:
        dim_items = [c for c in verified.confirmed_items if c.dimension == dim]
        if dim_items:
            brief_fields.append(
                BriefField(
                    dimension=dim,
                    label=DIMENSION_LABELS[dim],
                    status="Confirmed",
                    value="; ".join(item.claim for item in dim_items),
                    source_quotes=[item.source_quote for item in dim_items],
                )
            )
        else:
            brief_fields.append(
                BriefField(
                    dimension=dim,
                    label=DIMENSION_LABELS[dim],
                    status="To be confirmed",
                    value="To be confirmed",
                    source_quotes=[],
                )
            )

    # 2. Build deliverables checklist strictly from verified deliverables & feature scope
    checklist: List[DeliverableItem] = []
    scope_items = [
        c
        for c in verified.confirmed_items
        if c.dimension in (KickoffDimension.DELIVERABLES, KickoffDimension.FEATURE_SCOPE)
    ]
    for idx, item in enumerate(scope_items, start=1):
        checklist.append(
            DeliverableItem(
                id=f"deliv-{idx}",
                text=item.claim,
                status="Confirmed",
                source_quote=item.source_quote,
            )
        )

    # Append explicit "To be confirmed" checklist rows for missing core dimensions
    for missing in verified.missing_decisions:
        checklist.append(
            DeliverableItem(
                id=f"deliv-tbc-{missing.dimension.value}",
                text=f"{missing.dimension_label} — To be confirmed",
                status="To be confirmed",
                source_quote=None,
            )
        )

    # 3. Build P1/P2/P3 prioritized questions (capped at max_questions)
    llm_q_by_dim = {q.dimension: q for q in raw.suggested_questions}
    questions: List[PrioritizedQuestion] = []
    covered_dims: set[KickoffDimension] = set()

    for missing in verified.missing_decisions:
        if len(questions) >= max_questions:
            break
        llm_q = llm_q_by_dim.get(missing.dimension)
        default_q, default_why = DEFAULT_DIMENSION_QUESTIONS[missing.dimension]
        questions.append(
            PrioritizedQuestion(
                id=f"q-{len(questions) + 1}",
                priority=missing.priority,
                dimension=missing.dimension,
                dimension_label=missing.dimension_label,
                question=llm_q.question.strip() if llm_q else default_q,
                why_it_matters=llm_q.why_it_matters.strip() if llm_q else default_why,
            )
        )
        covered_dims.add(missing.dimension)

    # Fill remaining slots up to max_questions with clarifying questions for unclear phrases
    for unclear in verified.unclear_items:
        if len(questions) >= max_questions:
            break
        questions.append(
            PrioritizedQuestion(
                id=f"q-{len(questions) + 1}",
                priority="P2",
                dimension=KickoffDimension.FEATURE_SCOPE,
                dimension_label="Clarify Wording",
                question=f'You mentioned "{unclear.source_quote}" — could you share what that means concretely (e.g., specific criteria or references)?',
                why_it_matters=unclear.risk_reason,
            )
        )

    priority_rank = {"P1": 0, "P2": 1, "P3": 2}
    questions.sort(key=lambda q: priority_rank[q.priority])
    for idx, q in enumerate(questions, start=1):
        q.id = f"q-{idx}"

    # 4. Format copy-ready Markdown brief and polite client follow-up message
    brief_lines = [
        "# Draft Project Brief",
        f"**Kickoff Readiness:** {verified.readiness_score}% ({verified.confirmed_dimensions_count}/6 dimensions confirmed)",
        "",
        f"**Summary:** {raw.project_summary.strip()}",
        "",
        "## Scope & Kickoff Details",
    ]
    for field in brief_fields:
        brief_lines.append(f"- **{field.label} ({field.status}):** {field.value}")

    brief_lines.extend(["", "## Deliverables Checklist"])
    for item in checklist:
        marker = "[x]" if item.status == "Confirmed" else "[ ]"
        brief_lines.append(f"- {marker} {item.text}")

    copy_brief_markdown = "\n".join(brief_lines)

    question_lines = [
        "Hi there,",
        "",
        "Thanks for sharing the project details! Before we kick off, could you quickly clarify a few points so we make sure everything matches what you expect?",
        "",
    ]
    for idx, q in enumerate(questions, start=1):
        question_lines.append(f"{idx}. [{q.priority}] {q.question}")
    question_lines.extend(["", "Once these are confirmed, we can lock in the final scope and timeline right away."])
    copy_questions_text = "\n".join(question_lines)

    return AnalyzeResponse(
        processed_request=processed_request,
        redacted_count=redacted_count,
        project_summary=raw.project_summary.strip(),
        readiness_score=verified.readiness_score,
        confirmed_dimensions_count=verified.confirmed_dimensions_count,
        blocked_assumptions_count=len(verified.blocked_assumptions),
        blocked_assumptions=verified.blocked_assumptions,
        highlights=verified.highlights,
        confirmed_items=verified.confirmed_items,
        unclear_items=verified.unclear_items,
        missing_decisions=verified.missing_decisions,
        brief_fields=brief_fields,
        deliverables_checklist=checklist,
        prioritized_questions=questions,
        copy_brief_markdown=copy_brief_markdown,
        copy_questions_text=copy_questions_text,
        model_used=model_used,
    )