
import type { ReactNode } from 'react'
import type { HighlightSpan } from '../types'

interface Props {
  text: string
  highlights: HighlightSpan[]
}

export function HighlightedText({ text, highlights }: Props) {
  if (!highlights.length) {
    return (
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
        {text}
      </p>
    )
  }

  const ordered = [...highlights]
    .filter((s) => s.start >= 0 && s.end > s.start && s.end <= text.length)
    .sort((a, b) => a.start - b.start)

  const parts: ReactNode[] = []
  let cursor = 0

  for (const span of ordered) {
    if (span.start < cursor) continue
    if (span.start > cursor) {
      parts.push(
        <span key={`txt-${cursor}`}>{text.slice(cursor, span.start)}</span>
      )
    }

    const isConfirmed = span.kind === 'confirmed'
    parts.push(
      <mark
        key={`${span.item_id}-${span.start}`}
        title={isConfirmed ? 'Verified Confirmed Requirement' : 'Unclear / Ambiguous Phrase'}
        className={
          isConfirmed
            ? 'rounded bg-emerald-100 px-1 py-0.5 text-emerald-950 border-b-2 border-emerald-500'
            : 'rounded bg-amber-100 px-1 py-0.5 text-amber-950 border-b-2 border-amber-500'
        }
      >
        {text.slice(span.start, span.end)}
      </mark>
    )
    cursor = span.end
  }

  if (cursor < text.length) {
    parts.push(<span key={`txt-end`}>{text.slice(cursor)}</span>)
  }

  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
      {parts}
    </p>
  )
}
