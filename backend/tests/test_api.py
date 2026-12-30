from fastapi.testclient import TestClient

import app.main as main_module
from app.schemas import KickoffDimension, RawConfirmedItem, RawExtractionResult

client = TestClient(main_module.app)


def setup_function() -> None:
    main_module.rate_limiter.reset()


def test_health_endpoint_ok() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["stateless"] is True
    assert "primary_model" in data
    assert "fallback_model" in data


def test_samples_endpoint_returns_three_items() -> None:
    resp = client.get("/api/samples")
    assert resp.status_code == 200
    samples = resp.json()["samples"]
    assert len(samples) == 3
    assert all("id" in s and "text" in s for s in samples)


def test_analyze_blocks_hallucination_and_redacts_contacts(monkeypatch) -> None:
    def fake_extract(_: str):
        return (
            RawExtractionResult(
                project_summary="3-page bakery website.",
                confirmed_items=[
                    RawConfirmedItem(
                        dimension=KickoffDimension.DELIVERABLES,
                        claim="3-page website",
                        source_quote="3-page website",
                    ),
                    # Deliberate hallucination — quote does not exist in input
                    RawConfirmedItem(
                        dimension=KickoffDimension.TECHNICAL_CONSTRAINTS,
                        claim="Hosted on AWS with Stripe",
                        source_quote="deploy on AWS with Stripe checkout",
                    ),
                ],
            ),
            "mock-gemini-test",
        )

    monkeypatch.setattr(main_module, "extract_raw", fake_extract)

    resp = client.post(
        "/api/analyze",
        json={
            "raw_request": "Need a modern 3-page website ASAP. Email me at owner@bakery.in or +91 98765-43210.",
            "redact_contacts": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["model_used"] == "mock-gemini-test"
    assert body["redacted_count"] == 2
    assert "[REDACTED_EMAIL]" in body["processed_request"]
    assert "[REDACTED_PHONE]" in body["processed_request"]
    assert body["blocked_assumptions_count"] == 1
    assert body["confirmed_dimensions_count"] == 1
    assert body["readiness_score"] == 17
    tbc = [f for f in body["brief_fields"] if f["status"] == "To be confirmed"]
    assert len(tbc) == 5
    unclear_terms = {u["term"].lower() for u in body["unclear_items"]}
    assert {"modern", "asap"}.issubset(unclear_terms)


def test_analyze_rejects_short_and_whitespace_input() -> None:
    assert client.post("/api/analyze", json={"raw_request": "hi"}).status_code == 422
    assert client.post("/api/analyze", json={"raw_request": "            "}).status_code == 422


def test_analyze_rejects_oversized_input() -> None:
    huge = "a" * 6001
    assert client.post("/api/analyze", json={"raw_request": huge}).status_code == 422