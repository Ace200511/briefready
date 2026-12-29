from app.brief_builder import build_response
from app.schemas import (
    KickoffDimension,
    RawConfirmedItem,
    RawExtractionResult,
    RawMissingDecision,
    RawUnclearItem,
)
from app.verifier import find_quote_span, redact_contacts, verify_extraction


def test_blocks_hallucinated_confirmed_items():
    original = "We need a simple 3-page website for our bakery ASAP."
    raw = RawExtractionResult(
        project_summary="A 3-page bakery website.",
        confirmed_items=[
            RawConfirmedItem(
                dimension=KickoffDimension.DELIVERABLES,
                claim="3-page website for a bakery",
                source_quote="3-page website for our bakery",
            ),
            # Fabricated quote / silent AI assumption
            RawConfirmedItem(
                dimension=KickoffDimension.TECHNICAL_CONSTRAINTS,
                claim="Deploy on AWS with Stripe checkout",
                source_quote="hosted on AWS with Stripe payments",
            ),
        ],
    )

    verified = verify_extraction(original, raw)
    assert len(verified.confirmed_items) == 1
    assert verified.blocked_assumptions_count if hasattr(verified, "blocked_assumptions_count") else len(verified.blocked_assumptions) == 1
    assert verified.confirmed_items[0].dimension == KickoffDimension.DELIVERABLES


def test_quote_span_normalizes_whitespace_and_smart_quotes():
    original = "Client wants a “clean”   landing\npage by Jan 20."
    span = find_quote_span(original, '"clean" landing page by Jan 20')
    assert span is not None
    start, end = span
    assert "landing" in original[start:end]


def test_vague_term_scanner_catches_missed_qualifiers():
    original = "Build a modern, simple dashboard quickly."
    raw = RawExtractionResult(project_summary="Dashboard request.")
    verified = verify_extraction(original, raw)
    terms = {u.term.lower() for u in verified.unclear_items}
    assert {"modern", "simple", "quickly"}.issubset(terms)


def test_readiness_score_and_to_be_confirmed_fields():
    original = "Need a 5-page portfolio site built in React by Feb 10."
    raw = RawExtractionResult(
        project_summary="5-page React portfolio site due Feb 10.",
        confirmed_items=[
            RawConfirmedItem(
                dimension=KickoffDimension.DELIVERABLES,
                claim="5-page portfolio site",
                source_quote="5-page portfolio site",
            ),
            RawConfirmedItem(
                dimension=KickoffDimension.TECHNICAL_CONSTRAINTS,
                claim="Built in React",
                source_quote="built in React",
            ),
            RawConfirmedItem(
                dimension=KickoffDimension.TIMELINE,
                claim="Delivery by Feb 10",
                source_quote="by Feb 10",
            ),
        ],
        missing_decisions=[
            RawMissingDecision(dimension=KickoffDimension.CONTENT_OWNER, reason="Unclear who provides copy.")
        ],
    )

    verified = verify_extraction(original, raw)
    response = build_response(original, 0, raw, verified, model_used="test-stub")

    assert response.confirmed_dimensions_count == 3
    assert response.readiness_score == 50
    tbc_fields = [f for f in response.brief_fields if f.status == "To be confirmed"]
    assert len(tbc_fields) == 3
    assert all(f.value == "To be confirmed" for f in tbc_fields)
    assert 1 <= len(response.prioritized_questions) <= 7
    assert response.prioritized_questions[0].priority == "P1"


def test_redact_contacts_masks_email_and_phone():
    text = "Reach Rahul at rahul@example.com or +91 98765-43210 for access."
    redacted, count = redact_contacts(text)
    assert "[REDACTED_EMAIL]" in redacted
    assert "[REDACTED_PHONE]" in redacted
    assert count == 2