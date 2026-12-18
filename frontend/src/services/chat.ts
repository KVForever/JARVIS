import type { Settings } from '../settings'

export type Message = { role: 'user' | 'assistant'; content: string }
export type LocalModel = { name: string; chat: boolean }
export type ModelList = { models: LocalModel[]; model: string | null; name: string }
export type Reply = { model: string; reply: string }

async function api(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch('/api/' + path, init).catch(() => {
    throw new Error('Cannot reach JARVIS. Check that the local server is running.')
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.detail === 'string' ? data.detail :
      'JARVIS could not process this request. Try again with a shorter message.')
  }
  return response
}

export async function installedModels(): Promise<ModelList> {
  const response = await api('models', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  return response.json()
}

export function recentMessages(messages: Message[]) {
  // Keep the last ten complete exchanges and the new question.
  return messages.slice(-21).map(({ role, content }) => ({
    role, content: content.slice(0, 32000),
  }))
}

export async function readReply(body: ReadableStream<Uint8Array>, onText: (text: string) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let reply = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) throw new Error('The reply was interrupted. Try again.')
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event.error) throw new Error(event.error)
        if (event.done && reply.trim()) return reply.trim()
        if (typeof event.delta !== 'string') throw new Error('Invalid reply from JARVIS.')
        reply += event.delta
        onText(reply)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export async function send(
  messages: Message[], model: string, settings: Settings, onText: (text: string) => void,
) {
  const response = await api('chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, messages: recentMessages(messages), stream: settings.stream,
      display_name: settings.displayName?.trim(), tone: settings.tone,
    }),
  })
  if (settings.stream && response.body) return readReply(response.body, onText)
  const data: Reply = await response.json()
  return data.reply
}

