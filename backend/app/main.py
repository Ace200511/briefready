import os
import time
from collections import defaultdict, deque
from pathlib import Path
from threading import Lock
from typing import Deque

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from app.brief_builder import build_response
from app.extractor import ExtractorError, extract_raw
from app.samples import SAMPLE_REQUESTS
from app.schemas import AnalyzeRequest, AnalyzeResponse
from app.verifier import redact_contacts, verify_extraction

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=False)

app = FastAPI(
    title="BriefReady API",
    version="0.2.0",
    description=(
        "Stateless API that turns a messy client project request into an evidence-grounded "
        "requirement audit, confirmed-only brief, deliverables checklist, and prioritized questions."
    ),
)


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,[http://127.0.0.1:5173](http://127.0.0.1:5173)")
    origins = [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:5173"]


app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_allowed_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


class InMemoryRateLimiter:
    """Lightweight sliding-window limiter for single-instance stateless deployments."""

    def __init__(self, max_requests: int = 20, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Rate limit reached. Please wait a minute and try again.",
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = InMemoryRateLimiter(
    max_requests=int(os.getenv("RATE_LIMIT_PER_MIN", "20")),
    window_seconds=60,
)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


@app.get("/health")
def health_check() -> dict:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    return {
        "status": "ok",
        "stateless": True,
        "gemini_configured": bool(api_key and api_key != "your_google_ai_studio_key_here"),
        "primary_model": os.getenv("GEMINI_PRIMARY_MODEL", "gemini-3.8-flash").strip(),
        "fallback_model": os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite").strip(),
    }


@app.get("/api/samples")
def list_samples() -> dict:
    return {"samples": SAMPLE_REQUESTS}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_request(payload: AnalyzeRequest, request: Request) -> AnalyzeResponse:
    rate_limiter.check(_client_ip(request))

    cleaned_input = payload.raw_request.strip()
    if len(cleaned_input) < 10:
        raise HTTPException(
            status_code=422,
            detail="Please provide at least 10 non-whitespace characters describing the client request.",
        )

    if payload.redact_contacts:
        processed_text, redacted_count = redact_contacts(cleaned_input)
    else:
        processed_text, redacted_count = cleaned_input, 0

    try:
        raw_result, model_used = extract_raw(processed_text)
    except ExtractorError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    verified = verify_extraction(processed_text, raw_result)
    return build_response(
        processed_request=processed_text,
        redacted_count=redacted_count,
        raw=raw_result,
        verified=verified,
        model_used=model_used,
    )