export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown> = {}) { super(message) }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...init })
  const body = await response.json().catch(() => ({})) as { message?: string }
  if (!response.ok) throw new ApiError(body.message ?? 'No fue posible completar la operación.', response.status, body as Record<string, unknown>)
  return body as T
}

export const attachmentLimitMessage = 'El adjunto no puede superar los 4 MB.'

// Dictamen con adjunto opcional: JSON sin archivo; con archivo, FormData con "payload" (JSON) y "attachment".
export function reviewDecisionInit(payload: unknown, file: File | null): RequestInit {
  if (!file) return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
  const form = new FormData()
  form.set('payload', JSON.stringify(payload))
  form.set('attachment', file)
  return { method: 'POST', body: form }
}
