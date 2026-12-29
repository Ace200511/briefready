import re
from dataclasses import dataclass
from typing import List, Optional, Tuple

from app.schemas import (
    DIMENSION_LABELS,
    DIMENSION_PRIORITY,
    HighlightSpan,
    KickoffDimension,
    MissingDecision,
    RawExtractionResult,
    VerifiedConfirmedItem,
    VerifiedUnclearItem,
)

# Deterministic high-risk vague qualifiers that trigger scope creep if left unclarified
VAGUE_LEXICON: dict[str, str] = {
    "modern": "Subjective visual standard; needs concrete design references or brand guidelines.",
    "clean": "Ambiguous UI expectation; clarify layout density and reference examples.",
    "simple": "Hides functional scope; specify exact pages, user flows, and features included.",
    "basic": "Unclear feature floor; define the exact minimum viable feature list.",
    "user-friendly": "Unmeasurable UX goal; define target user persona and key tasks.",
    "user friendly": "Unmeasurable UX goal; define target user persona and key tasks.",
    "fast": "Undefined performance or delivery target; clarify load-time SLA or launch date.",
    "quickly": "No concrete deadline; confirm an exact target date and milestones.",
    "asap": "Creates deadline ambiguity; agree on a fixed calendar date and review buffer.",
    "soon": "Open-ended timeline; pin down an exact delivery date.",
    "urgent": "Unclear turnaround expectation; confirm deadline and rush-scope trade-offs.",
    "scalable": "Broad architectural requirement; clarify expected user volume and growth horizon.",
    "seamless": "Unclear integration expectation; specify exact third-party tools and handoffs.",
    "professional": "Subjective quality bar; align on reference sites or brand assets.",
    "nice": "Subjective aesthetic term; clarify concrete design expectations.",
    "good looking": "Subjective visual bar; request 2-3 reference examples.",
    "affordable": "Undefined budget range; confirm target budget or fixed scope boundaries.",
    "cheap": "Undefined budget cap; clarify cost constraints before choosing stack/services.",
    "etc": "Open-ended scope tail; enumerate every required item explicitly.",
    "and more": "Unbounded scope wording; list exact included features and exclusions.",
    "something like": "Reference-based ambiguity; specify which exact features to replicate vs. skip.",
    "maybe": "Uncommitted requirement; confirm whether it is in-scope or deferred to Phase 2.",
    "probably": "Unconfirmed decision; lock down yes/no before kickoff.",
}

DEFAULT_MISSING_REASONS: dict[KickoffDimension, str] = {
    KickoffDimension.DELIVERABLES: "Exact tangible outputs (pages, screens, repos, or files) are not explicitly listed.",
    KickoffDimension.FEATURE_SCOPE: "Specific functional features and out-of-scope boundaries are not confirmed.",
    KickoffDimension.TIMELINE: "No concrete launch date, milestones, or review windows are stated.",
    KickoffDimension.CONTENT_OWNER: "Not specified who provides copy, brand assets, images, or product data.",
    KickoffDimension.TECHNICAL_CONSTRAINTS: "Target stack, hosting, integrations, or device/browser constraints are unstated.",
    KickoffDimension.DEFINITION_OF_DONE: "No acceptance criteria, testing sign-off, or launch handover criteria are defined.",
}

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(
    r"(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)\d{3,5}(?:[\s.-]?\d{3,5})?(?!\w)"
)

def redact_contacts(text: str) -> Tuple[str, int]:
    """Redacts emails and phone numbers before sending text to an external LLM."""
    count = 0

    def _sub_email(_: re.Match[str]) -> str:
        nonlocal count
        count += 1
        return "[REDACTED_EMAIL]"

    def _sub_phone(match: re.Match[str]) -> str:
        nonlocal count
        digits = re.sub(r"\D", "", match.group(0))
        if not (10 <= len(digits) <= 15):
            return match.group(0)
        count += 1
        return "[REDACTED_PHONE]"

    redacted = EMAIL_RE.sub(_sub_email, text)
    redacted = PHONE_RE.sub(_sub_phone, redacted)
    return redacted, count


def _normalize_with_map(text: str) -> Tuple[str, List[int]]:
    """
    Normalizes case, smart punctuation, and repeated whitespace while
    preserving a character-index map back to the original string.
    """
    replacements = {
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": "-",
    }
    norm_chars: List[str] = []
    index_map: List[int] = []
    in_space = False

    for idx, ch in enumerate(text):
        ch = replacements.get(ch, ch).lower()
        if ch.isspace():
            if not in_space and norm_chars:
                norm_chars.append(" ")
                index_map.append(idx)
                in_space = True
        else:
            norm_chars.append(ch)
            index_map.append(idx)
            in_space = False

    if norm_chars and norm_chars[-1] == " ":
        norm_chars.pop()
        index_map.pop()

    return "".join(norm_chars), index_map


def find_quote_span(original: str, quote: str) -> Optional[Tuple[int, int]]:
    """
    Deterministically verifies that `quote` exists verbatim (allowing minor
    case/whitespace/smart-quote differences) inside `original`.
    Returns (start, end) character offsets in `original`, or None if fabricated.
    """
    if not quote:
        return None

    cleaned = quote.strip().strip('"\'“”‘’')
    if len(cleaned) < 3:
        return None

    # 1. Fast exact case-insensitive match
    direct_idx = original.lower().find(cleaned.lower())
    if direct_idx != -1:
        return direct_idx, direct_idx + len(cleaned)

    # 2. Normalized whitespace/punctuation match mapped back to original offsets
    norm_orig, idx_map = _normalize_with_map(original)
    norm_quote, _ = _normalize_with_map(cleaned)
    if len(norm_quote) < 3:
        return None

    pos = norm_orig.find(norm_quote)
    if pos == -1:
        return None

    start = idx_map[pos]
    end = idx_map[pos + len(norm_quote) - 1] + 1
    return start, end


def scan_vague_terms(original: str) -> List[VerifiedUnclearItem]:
    """Deterministic lexicon scan catching ambiguous qualifiers even if the LLM misses them."""
    findings: List[VerifiedUnclearItem] = []
    seen_spans: set[Tuple[int, int]] = set()

    for term, risk in VAGUE_LEXICON.items():
        pattern = re.compile(rf"\b{re.escape(term)}\b", re.IGNORECASE)
        for match in pattern.finditer(original):
            span = (match.start(), match.end())
            if span in seen_spans:
                continue
            seen_spans.add(span)
            findings.append(
                VerifiedUnclearItem(
                    id="",  # assigned during merge
                    term=match.group(0),
                    source_quote=original[match.start() : match.end()],
                    risk_reason=risk,
                    source="deterministic_scanner",
                    start=match.start(),
                    end=match.end(),
                )
            )
    findings.sort(key=lambda item: item.start)
    return findings


@dataclass
class VerificationOutput:
    confirmed_items: List[VerifiedConfirmedItem]
    unclear_items: List[VerifiedUnclearItem]
    missing_decisions: List[MissingDecision]
    highlights: List[HighlightSpan]
    blocked_assumptions: List[str]
    readiness_score: int
    confirmed_dimensions_count: int


def _spans_overlap(a_start: int, a_end: int, b_start: int, b_end: int) -> bool:
    return max(a_start, b_start) < min(a_end, b_end)


def verify_extraction(original_text: str, raw: RawExtractionResult) -> VerificationOutput:
    """
    Runs the deterministic anti-hallucination gate over raw LLM JSON output.
    - Strips any confirmed item whose quote is not verified in `original_text`.
    - Verifies and merges LLM unclear items with deterministic vague-term hits.
    - Guarantees all 6 kickoff dimensions are accounted for.
    - Produces non-overlapping highlight spans for the UI.
    """
    confirmed: List[VerifiedConfirmedItem] = []
    blocked: List[str] = []
    seen_confirmed_keys: set[Tuple[KickoffDimension, str]] = set()

    for item in raw.confirmed_items:
        span = find_quote_span(original_text, item.source_quote)
        if span is None:
            blocked.append(f"Blocked ungrounded claim ({item.dimension.value}): {item.claim}")
            continue

        start, end = span
        exact_quote = original_text[start:end]
        dedupe_key = (item.dimension, item.claim.strip().lower())
        if dedupe_key in seen_confirmed_keys:
            continue
        seen_confirmed_keys.add(dedupe_key)

        confirmed.append(
            VerifiedConfirmedItem(
                id=f"conf-{len(confirmed) + 1}",
                dimension=item.dimension,
                dimension_label=DIMENSION_LABELS[item.dimension],
                claim=item.claim.strip(),
                source_quote=exact_quote,
                start=start,
                end=end,
            )
        )

    # Verify LLM unclear items, then merge deterministic vague-term matches
    unclear: List[VerifiedUnclearItem] = []
    for item in raw.unclear_items:
        span = find_quote_span(original_text, item.source_quote)
        if span is None:
            # Try matching just the term before dropping
            span = find_quote_span(original_text, item.term)
        if span is None:
            continue

        start, end = span
        if any(_spans_overlap(start, end, u.start, u.end) for u in unclear):
            continue

        unclear.append(
            VerifiedUnclearItem(
                id=f"uncl-{len(unclear) + 1}",
                term=item.term.strip(),
                source_quote=original_text[start:end],
                risk_reason=item.risk_reason.strip(),
                source="llm",
                start=start,
                end=end,
            )
        )

    for hit in scan_vague_terms(original_text):
        if any(_spans_overlap(hit.start, hit.end, u.start, u.end) for u in unclear):
            continue
        hit.id = f"uncl-{len(unclear) + 1}"
        unclear.append(hit)

    unclear.sort(key=lambda u: u.start)

    # Audit all 6 kickoff dimensions deterministically
    confirmed_dims = {c.dimension for c in confirmed}
    llm_missing_reasons = {m.dimension: m.reason.strip() for m in raw.missing_decisions}

    missing: List[MissingDecision] = []
    for dim in KickoffDimension:
        if dim not in confirmed_dims:
            missing.append(
                MissingDecision(
                    dimension=dim,
                    dimension_label=DIMENSION_LABELS[dim],
                    priority=DIMENSION_PRIORITY[dim],
                    reason=llm_missing_reasons.get(dim) or DEFAULT_MISSING_REASONS[dim],
                )
            )

    priority_rank = {"P1": 0, "P2": 1, "P3": 2}
    missing.sort(key=lambda m: priority_rank[m.priority])

    confirmed_count = len(confirmed_dims)
    readiness_score = round((confirmed_count / len(KickoffDimension)) * 100)

    # Build clean non-overlapping highlight spans (preferring unclear on exact collision so risks stand out)
    raw_spans: List[HighlightSpan] = []
    for u in unclear:
        raw_spans.append(
            HighlightSpan(start=u.start, end=u.end, kind="unclear", item_id=u.id, quote=u.source_quote)
        )
    for c in confirmed:
        raw_spans.append(
            HighlightSpan(start=c.start, end=c.end, kind="confirmed", item_id=c.id, quote=c.source_quote)
        )

    # Sort by start, preferring unclear first, then shorter/more specific spans
    raw_spans.sort(key=lambda s: (s.start, 0 if s.kind == "unclear" else 1, s.end - s.start))
    highlights: List[HighlightSpan] = []
    for span in raw_spans:
        if not highlights or span.start >= highlights[-1].end:
            highlights.append(span)

    return VerificationOutput(
        confirmed_items=confirmed,
        unclear_items=unclear,
        missing_decisions=missing,
        highlights=highlights,
        blocked_assumptions=blocked,
        readiness_score=readiness_score,
        confirmed_dimensions_count=confirmed_count,
    )