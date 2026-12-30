import type { AnalyzeResponse, HealthResponse, SampleRequest } from './types'

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '')

export const FALLBACK_SAMPLES: SampleRequest[] = [
  {
    id: 'bakery-whatsapp',
    label: 'Bakery Website (WhatsApp)',
    channel: 'WhatsApp',
    text: 'Hey! We need a simple, modern 3-page website for our neighborhood bakery ASAP (Home, Menu, Contact). Show our cake catalog and a clean inquiry button. Maybe add WhatsApp order links too. Call me at +91 98765-43210 or email orders@crumbcraftbakery.in if anything is unclear.',
  },
  {
    id: 'saas-slack',
    label: 'SaaS Admin Dashboard (Slack)',
    channel: 'Slack',
    text: "Need a fast, scalable React admin dashboard with CSV export and basic role-based views for our ops team. Keep the UI super clean and user-friendly. Probably dark mode as well, etc. Should connect seamlessly to our existing backend API, let's get a first version out soon.",
  },
  {
    id: 'clinic-email',
    label: 'Clinic Booking Page (Email)',
    channel: 'Email',
    text: 'Hi, we would like a professional, mobile-friendly landing page with an appointment booking form for our dental clinic. Launch target is February 15, 2027. Our logo and doctor photos are ready in Google Drive and our clinic manager will share them. Make it look nice and easy to use for patients.',
  },
]

export async function pingHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`)
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`)
  }
  return res.json()
}

export async function fetchSamples(): Promise<SampleRequest[]> {
  try {
    const res = await fetch(`${API_BASE}/api/samples`)
    if (!res.ok) return FALLBACK_SAMPLES
    const data = await res.json()
    return Array.isArray(data?.samples) && data.samples.length > 0
      ? data.samples
      : FALLBACK_SAMPLES
  } catch {
    return FALLBACK_SAMPLES
  }
}

export async function analyzeRequest(
  rawRequest: string,
  redactContacts: boolean
): Promise<AnalyzeResponse> {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      raw_request: rawRequest,
      redact_contacts: redactContacts,
    }),
  })

  if (!res.ok) {
    let detail = `Request failed (${res.status})`
    try {
      const errBody = await res.json()
      if (typeof errBody?.detail === 'string') {
        detail = errBody.detail
      } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
        detail = errBody.detail[0].msg
      }
    } catch {
      // keep default status error
    }
    throw new Error(detail)
  }

  return res.json()
}
