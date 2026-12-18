import { expect, it } from 'vitest'
import { readReply, recentMessages, type Message } from './chat'

it('handles split JSON lines, split UTF-8 characters and line breaks', async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const data = [{ delta: 'Hi' }, { delta: ' 👋\n' }, { delta: 'there' }, { done: true }]
      const bytes = new TextEncoder().encode(data.map(row => JSON.stringify(row)).join('\n') + '\n')
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
  const updates: string[] = []
  expect(await readReply(stream, text => updates.push(text))).toBe('Hi 👋\nthere')
  expect(updates).toEqual(['Hi', 'Hi 👋\n', 'Hi 👋\nthere'])
})

it('rejects truncated replies', async () => {
  const body = new Response('{"delta":"partial"}\n').body!
  await expect(readReply(body, () => {})).rejects.toThrow('interrupted')
})

it('keeps complete pairs and the latest question without changing the transcript', () => {
  const turns: Message[] = Array.from({ length: 25 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: String(i),
  }))
  const context = recentMessages(turns)
  expect(context).toEqual(turns.slice(4))
  expect(turns).toHaveLength(25)
})

it('preserves short conversations', () => {
  const turns: Message[] = [{ role: 'user', content: 'Hello' }]
  expect(recentMessages(turns)).toEqual(turns)
})
