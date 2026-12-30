import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  FALLBACK_SAMPLES,
  analyzeRequest,
  fetchSamples,
  pingHealth,
} from './api'
import { HighlightedText } from './components/HighlightedText'
import type {
  AnalyzeResponse,
  BriefField,
  DeliverableItem,
  Priority,
  PrioritizedQuestion,
  SampleRequest,
} from './types'

type RightTab = 'audit' | 'brief' | 'questions'

const PRIORITY_STYLES: Record<Priority, string> = {
  P1: 'bg-rose-100 text-rose-800 border-rose-200',
  P2: 'bg-amber-100 text-amber-800 border-amber-200',
  P3: 'bg-slate-100 text-slate-700 border-slate-200',
}

export default function App() {
  const [samples, setSamples] = useState<SampleRequest[]>(FALLBACK_SAMPLES)
  const [rawRequest, setRawRequest] = useState(FALLBACK_SAMPLES[0].text)
  const [redactContacts, setRedactContacts] = useState(true)

  const [backendStatus, setBackendStatus] = useState<
    'waking' | 'ready' | 'unconfigured' | 'offline'
  >('waking')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [result, setResult] = useState<AnalyzeResponse | null>(null)
  const [activeTab, setActiveTab] = useState<RightTab>('audit')

  // Editable state for Tabs 2 & 3
  const [editableSummary, setEditableSummary] = useState('')
  const [editableBrief, setEditableBrief] = useState<BriefField[]>([])
  const [editableChecklist, setEditableChecklist] = useState<DeliverableItem[]>(
    []
  )
  const [editableQuestions, setEditableQuestions] = useState<
    PrioritizedQuestion[]
  >([])
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Silent Render warm-up ping + fetch samples
  useEffect(() => {
    let active = true
    pingHealth()
      .then((h) => {
        if (!active) return
        setBackendStatus(h.gemini_configured ? 'ready' : 'unconfigured')
      })
      .catch(() => {
        if (!active) return
        setBackendStatus('offline')
      })

    fetchSamples().then((list) => {
      if (active) setSamples(list)
    })

    return () => {
      active = false
    }
  }, [])

  const handleAnalyze = async () => {
    if (rawRequest.trim().length < 10) {
      setError('Paste at least 10 characters of a client request to audit.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const data = await analyzeRequest(rawRequest, redactContacts)
      setResult(data)
      setEditableSummary(data.project_summary)
      setEditableBrief(data.brief_fields.map((f) => ({ ...f })))
      setEditableChecklist(data.deliverables_checklist.map((d) => ({ ...d })))
      setEditableQuestions(data.prioritized_questions.map((q) => ({ ...q })))
      setBackendStatus('ready')
      setActiveTab('audit')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unexpected error while analyzing.'
      )
    } finally {
      setLoading(false)
    }
  }

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000)
    } catch {
      setError('Clipboard access was blocked by the browser.')
    }
  }

  const buildBriefText = (format: 'markdown' | 'plain') => {
    const score = result?.readiness_score ?? 0
    const count = result?.confirmed_dimensions_count ?? 0
    if (format === 'markdown') {
      const lines = [
        '# Draft Project Brief',
        `**Kickoff Readiness:** ${score}% (${count}/6 dimensions confirmed)`,
        '',
        `**Summary:** ${editableSummary}`,
        '',
        '## Scope & Kickoff Details',
        ...editableBrief.map(
          (f) => `- **${f.label} (${f.status}):** ${f.value}`
        ),
        '',
        '## Deliverables Checklist',
        ...editableChecklist.map(
          (item) =>
            `- ${item.status === 'Confirmed' ? '[x]' : '[ ]'} ${item.text}`
        ),
      ]
      return lines.join('\n')
    }

    const lines = [
      'DRAFT PROJECT BRIEF',
      `Kickoff Readiness: ${score}% (${count}/6 dimensions confirmed)`,
      '',
      `Summary: ${editableSummary}`,
      '',
      'SCOPE & KICKOFF DETAILS',
      ...editableBrief.map((f) => `* ${f.label} [${f.status}]: ${f.value}`),
      '',
      'DELIVERABLES CHECKLIST',
      ...editableChecklist.map(
        (item) =>
          `${item.status === 'Confirmed' ? '[CONFIRMED]' : '[TBC]'} ${item.text}`
      ),
    ]
    return lines.join('\n')
  }

  const buildQuestionsReply = () => {
    const lines = [
      'Hi there,',
      '',
      'Thanks for sharing the project details! Before we kick off, could you quickly clarify a few points so we make sure everything matches what you expect?',
      '',
      ...editableQuestions.map(
        (q, idx) => `${idx + 1}. [${q.priority}] ${q.question}`
      ),
      '',
      'Once these are confirmed, we can lock in the final scope and timeline right away.',
    ]
    return lines.join('\n')
  }

  const updateBriefValue = (idx: number, value: string) => {
    setEditableBrief((prev) =>
      prev.map((field, i) =>
        i === idx
          ? {
              ...field,
              value,
              status:
                value.trim().toLowerCase() === 'to be confirmed' || !value.trim()
                  ? 'To be confirmed'
                  : 'Confirmed',
            }
          : field
      )
    )
  }

  const updateChecklistText = (id: string, text: string) => {
    setEditableChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, text } : item))
    )
  }

  const toggleChecklistStatus = (id: string) => {
    setEditableChecklist((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status:
                item.status === 'Confirmed' ? 'To be confirmed' : 'Confirmed',
            }
          : item
      )
    )
  }

  const addChecklistItem = () => {
    setEditableChecklist((prev) => [
      ...prev,
      {
        id: `deliv-custom-${Date.now()}`,
        text: 'New deliverable — To be confirmed',
        status: 'To be confirmed',
      },
    ])
  }

  const removeChecklistItem = (id: string) => {
    setEditableChecklist((prev) => prev.filter((item) => item.id !== id))
  }

  const updateQuestionText = (id: string, question: string) => {
    setEditableQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, question } : q))
    )
  }

  const removeQuestion = (id: string) => {
    setEditableQuestions((prev) => prev.filter((q) => q.id !== id))
  }

  const addQuestion = () => {
    setEditableQuestions((prev) => [
      ...prev,
      {
        id: `q-custom-${Date.now()}`,
        priority: 'P2',
        dimension: 'feature_scope',
        dimension_label: 'Custom Follow-up',
        question: 'Could you clarify this requirement before kickoff?',
        why_it_matters: 'Added manually before sending to the client.',
      },
    ])
  }

  const readinessBarColor =
    (result?.readiness_score ?? 0) >= 67
      ? 'bg-emerald-500'
      : (result?.readiness_score ?? 0) >= 34
        ? 'bg-amber-500'
        : 'bg-rose-500'

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  BriefReady
                </h1>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  Stateless · Zero-Login
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Evidence-grounded client brief auditor — zero silent AI
                assumptions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {backendStatus === 'ready' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 border border-emerald-200">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                API Ready
              </span>
            )}
            {backendStatus === 'waking' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700 border border-amber-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Waking Backend...
              </span>
            )}
            {backendStatus === 'unconfigured' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800 border border-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                Backend Online (Add GEMINI_API_KEY)
              </span>
            )}
            {backendStatus === 'offline' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 font-medium text-rose-700 border border-rose-200">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Backend Offline
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Split-Screen Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* LEFT PANE: Source Input & Highlights */}
        <section className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                1. Paste Client Message
              </h2>
              <span className="text-xs text-slate-400">
                {rawRequest.length}/6000
              </span>
            </div>

            {/* 1-Click Realistic Samples */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              {samples.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setRawRequest(sample.text)
                    setError(null)
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <textarea
              value={rawRequest}
              onChange={(e) => setRawRequest(e.target.value)}
              maxLength={6000}
              rows={7}
              placeholder="Paste a messy WhatsApp message, email, or Slack thread from a client..."
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={redactContacts}
                  onChange={(e) => setRedactContacts(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                Redact emails &amp; phone numbers before analysis
              </label>

              <button
                type="button"
                onClick={handleAnalyze}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Auditing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Audit Request
                  </>
                )}
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}
          </div>

          {/* Annotated Source Highlights + Readiness Card */}
          {result && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Kickoff Readiness
                  </h3>
                  <span className="text-lg font-bold text-slate-900">
                    {result.readiness_score}%
                  </span>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full transition-all duration-300 ${readinessBarColor}`}
                    style={{ width: `${result.readiness_score}%` }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    <strong>{result.confirmed_dimensions_count}/6</strong>{' '}
                    kickoff dimensions confirmed
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    <ShieldAlert className="h-3.5 w-3.5 text-slate-600" />
                    {result.blocked_assumptions_count} AI assumptions blocked
                  </span>
                </div>

                {result.missing_decisions.length > 0 && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Missing Decisions ({result.missing_decisions.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.missing_decisions.map((m) => (
                        <span
                          key={m.dimension}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLES[m.priority]}`}
                        >
                          <span className="font-bold">{m.priority}</span>
                          {m.dimension_label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Evidence-Highlighted Source
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] font-medium">
                    <span className="inline-flex items-center gap-1 text-emerald-800">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-500" />
                      Confirmed
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-800">
                      <span className="h-2.5 w-2.5 rounded-sm bg-amber-200 border border-amber-500" />
                      Unclear
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  <HighlightedText
                    text={result.processed_request}
                    highlights={result.highlights}
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>Model: {result.model_used}</span>
                  {result.redacted_count > 0 && (
                    <span>
                      {result.redacted_count} contact item(s) redacted
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* RIGHT PANE: 3 Tabs */}
        <section className="flex flex-col lg:col-span-7">
          <div className="flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
            {/* Tab Header */}
            <div className="flex border-b border-slate-200 px-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                  activeTab === 'audit'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                Requirement Audit
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('brief')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                  activeTab === 'brief'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <FileText className="h-4 w-4" />
                Editable Brief &amp; Checklist
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                  activeTab === 'questions'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <HelpCircle className="h-4 w-4" />
                Client Questions
                {result && (
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                    {editableQuestions.length}
                  </span>
                )}
              </button>
            </div>

            {/* Tab Content */}
            <div className="flex-1 p-5">
              {!result ? (
                <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-800">
                    Ready to audit a client message
                  </h3>
                  <p className="mt-1 max-w-md text-sm text-slate-500">
                    Pick one of the 3 sample requests on the left or paste your
                    own WhatsApp/email thread, then click{' '}
                    <strong>Audit Request</strong>. Every confirmed claim is
                    checked verbatim against the source text.
                  </p>
                </div>
              ) : activeTab === 'audit' ? (
                <div className="space-y-6">
                  {/* Anti-Hallucination Gate Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-slate-700">
                      Deterministic Verification Gate:{' '}
                      <strong>{result.confirmed_items.length}</strong> quote-verified{' '}
                      · <strong>{result.unclear_items.length}</strong> vague
                      risks · <strong>{result.blocked_assumptions_count}</strong>{' '}
                      hallucinated claims blocked
                    </span>
                  </div>

                  {/* Confirmed Requirements */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      Confirmed Requirements ({result.confirmed_items.length})
                    </h3>
                    {result.confirmed_items.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                        No concrete requirements could be verified verbatim in
                        this message.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {result.confirmed_items.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {item.claim}
                              </span>
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                {item.dimension_label}
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs text-emerald-900/80">
                              Evidence:{' '}
                              <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">
                                &ldquo;{item.source_quote}&rdquo;
                              </span>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Unclear / Risky Phrases */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-700">
                      <AlertTriangle className="h-4 w-4" />
                      Unclear / Subjective Phrases ({result.unclear_items.length}
                      )
                    </h3>
                    {result.unclear_items.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                        No high-risk ambiguous qualifiers detected.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {result.unclear_items.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-lg border border-amber-200 bg-amber-50/60 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-xs font-bold text-amber-950">
                                &ldquo;{item.source_quote}&rdquo;
                              </span>
                              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 border border-amber-200">
                                {item.source === 'deterministic_scanner'
                                  ? 'Rule Scanner'
                                  : 'AI Audit'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-700">
                              {item.risk_reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Missing Decisions */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-700">
                      <ShieldAlert className="h-4 w-4" />
                      Missing Kickoff Decisions (
                      {result.missing_decisions.length})
                    </h3>
                    {result.missing_decisions.length === 0 ? (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                        All 6 kickoff dimensions have verified statements!
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {result.missing_decisions.map((m) => (
                          <div
                            key={m.dimension}
                            className="rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {m.dimension_label}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[11px] font-bold ${PRIORITY_STYLES[m.priority]}`}
                              >
                                {m.priority}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600">
                              {m.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Blocked Hallucinations (if any) */}
                  {result.blocked_assumptions.length > 0 && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                      <p className="text-xs font-bold text-rose-800">
                        Blocked Ungrounded AI Assumptions (
                        {result.blocked_assumptions.length})
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-rose-700">
                        {result.blocked_assumptions.map((msg, i) => (
                          <li key={i}>{msg}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : activeTab === 'brief' ? (
                <div className="space-y-5">
                  {/* Copy Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">
                      Every field below is inline-editable. Unconfirmed gaps
                      stay locked as <strong>To be confirmed</strong>.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyText('brief-md', buildBriefText('markdown'))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        {copiedKey === 'brief-md' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'brief-md'
                          ? 'Copied!'
                          : 'Copy Markdown'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('brief-txt', buildBriefText('plain'))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {copiedKey === 'brief-txt' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'brief-txt'
                          ? 'Copied!'
                          : 'Copy Plain Text'}
                      </button>
                    </div>
                  </div>

                  {/* Summary */}
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Project Summary
                    </label>
                    <textarea
                      rows={2}
                      value={editableSummary}
                      onChange={(e) => setEditableSummary(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-800 focus:border-slate-900 focus:outline-none"
                    />
                  </div>

                  {/* 6 Kickoff Brief Fields */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Kickoff Dimensions
                    </h3>
                    {editableBrief.map((field, idx) => (
                      <div
                        key={field.dimension}
                        className="rounded-lg border border-slate-200 p-3"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-slate-800">
                            {field.label}
                          </label>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              field.status === 'Confirmed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {field.status}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={field.value}
                          onChange={(e) =>
                            updateBriefValue(idx, e.target.value)
                          }
                          className="w-full rounded-md border border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-sm text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Deliverables Checklist */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Deliverables Checklist ({editableChecklist.length})
                      </h3>
                      <button
                        type="button"
                        onClick={addChecklistItem}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Item
                      </button>
                    </div>

                    <div className="space-y-2">
                      {editableChecklist.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"
                        >
                          <input
                            type="checkbox"
                            checked={item.status === 'Confirmed'}
                            onChange={() => toggleChecklistStatus(item.id)}
                            title="Toggle Confirmed / To be confirmed"
                            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                          />
                          <input
                            type="text"
                            value={item.text}
                            onChange={(e) =>
                              updateChecklistText(item.id, e.target.value)
                            }
                            className="flex-1 bg-transparent text-sm text-slate-800 focus:outline-none"
                          />
                          <span
                            className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-block ${
                              item.status === 'Confirmed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeChecklistItem(item.id)}
                            aria-label="Remove item"
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">
                      Blocker-first questions ordered by delivery risk (P1 → P2
                      → P3). Edit inline before copying.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={addQuestion}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('questions', buildQuestionsReply())
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {copiedKey === 'questions' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'questions'
                          ? 'Copied Reply!'
                          : 'Copy for Email / WhatsApp'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {editableQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-lg border border-slate-200 p-3"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-2 py-0.5 text-[11px] font-bold ${PRIORITY_STYLES[q.priority]}`}
                            >
                              {q.priority}
                            </span>
                            <span className="text-xs font-semibold text-slate-700">
                              Q{idx + 1} · {q.dimension_label}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeQuestion(q.id)}
                            aria-label="Remove question"
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={q.question}
                          onChange={(e) =>
                            updateQuestionText(q.id, e.target.value)
                          }
                          className="w-full rounded-md border border-slate-200 bg-slate-50/50 p-2 text-sm text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          Why it matters: {q.why_it_matters}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
