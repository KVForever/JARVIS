import { memo, useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { ArrowUp, Check, Copy, LockKeyhole, RefreshCw, Settings, SquarePen } from 'lucide-react'
import { Core } from './components/Core'
import { ModelPicker } from './components/ModelPicker'
import { SettingsPage } from './components/SettingsPage'
import { useSettings } from './settings'
import { installedModels, send, type Message, type ModelList } from './services/chat'

const modelKey = 'jarvis.selectedModel'

function greeting() {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

const Answer = memo(function Answer({ content, writing }: { content: string; writing?: boolean }) {
  const [copyState, setCopyState] = useState('Copy reply')
  async function copy() {
    try {
      await navigator.clipboard.writeText(content)
      setCopyState('Copied')
    } catch {
      setCopyState('Select the reply to copy it manually')
    }
    setTimeout(() => setCopyState('Copy reply'), 2000)
  }
  return <article className="answer">
    <div className="sender jarvis-mark" role="img" aria-label="JARVIS" />
    <Markdown skipHtml disallowedElements={['img']} components={{
      a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
    }}>{content}</Markdown>
    {!writing && <button className="copy" onClick={copy} aria-label={copyState} title={copyState}>
      {copyState === 'Copied' ? <Check size={15} /> : <Copy size={15} />}
      {copyState !== 'Copy reply' && copyState}
    </button>}
  </article>
})

export function App() {
  const [catalog, setCatalog] = useState<ModelList | null>(null)
  const [preference, setPreference] = useState(() => {
    try { return localStorage.getItem(modelKey) } catch { return null }
  })
  const { settings, update, persistent } = useSettings()
  const name = settings.displayName?.trim() ?? catalog?.name
  const savedModel = catalog?.models.find(item => item.name === preference && item.chat)
  const model = savedModel?.name ?? catalog?.model ?? undefined
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [partial, setPartial] = useState('')
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(location.hash === '#settings')
  const input = useRef<HTMLTextAreaElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const followReply = useRef(true)
  const dialog = useRef<HTMLDialogElement>(null)
  const empty = messages.length === 0

  async function connect() {
    setChecking(true)
    setError('')
    try {
      setCatalog(await installedModels())
    } catch (err) {
      setCatalog(null)
      setError((err as Error).message)
    } finally {
      setChecking(false)
    }
  }

  function selectModel(value: string) {
    setPreference(value)
    try {
      localStorage.setItem(modelKey, value)
    } catch {
      // Keep the choice in this tab if browser storage is disabled.
    }
    input.current?.focus()
  }

  useEffect(() => {
    const syncPage = () => setSettingsOpen(location.hash === '#settings')
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  function openSettings() {
    history.pushState({ fromChat: true }, '', '#settings')
    setSettingsOpen(true)
  }

  function backToChat() {
    if (history.state?.fromChat) {
      history.back()
    } else {
      history.replaceState(null, '', location.pathname + location.search)
      setSettingsOpen(false)
    }
  }

  useEffect(() => { void connect() }, [])
  useEffect(() => {
    const field = input.current!
    field.style.height = 'auto'
    field.style.height = field.scrollHeight + 'px'
  }, [draft])
  useEffect(() => {
    if (followReply.current) bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages, pending, partial])

  async function submit() {
    const content = draft.trim()
    if (!content || pending || checking || !model) return
    const turns: Message[] = [...messages, { role: 'user', content }]
    followReply.current = true
    setMessages(turns)
    setDraft('')
    setError('')
    setPending(true)
    const timer = setTimeout(() => setSlow(true), 8000)
    try {
      const reply = await send(turns, model, settings, setPartial)
      setMessages([...turns, { role: 'assistant', content: reply }])
    } catch (err) {
      setMessages(messages)
      setDraft(draft)
      setError((err as Error).message)
      setCatalog(null)
    } finally {
      clearTimeout(timer)
      setPartial('')
      setPending(false)
      setSlow(false)
      input.current?.focus()
    }
  }

  function clearChat() {
    dialog.current?.close()
    setMessages([])
    setDraft('')
    void connect()
    input.current?.focus()
  }

  return <>
    <header>
      <div className="brand jarvis-mark" role="img" aria-label="JARVIS" />
      <div className={'status ' + (catalog ? 'online' : '')} role="status">
        {catalog ? 'Ollama online' : checking ? 'Connecting' : 'Unavailable'}
      </div>
      <div className="header-actions">
        <button className="new" aria-label="New chat" title="New chat" disabled={pending} onClick={() => {
          if (!empty || draft.trim()) dialog.current?.showModal()
          else clearChat()
        }}><SquarePen size={19} /></button>
        <button aria-label="Settings" title="Settings" onClick={openSettings}>
          <Settings size={20} />
        </button>
      </div>
    </header>

    <main className={empty ? 'welcome' : 'conversation'}>
      {empty ? <div className="intro">
        <Core paused={settingsOpen} settings={settings} />
        <h1>{greeting()}{name && <>, <span>{name}</span></>}</h1>
        <p>How can I help you today?</p>
      </div> : <section className="thread" role="log" aria-label="Conversation"
        onScroll={event => {
          const el = event.currentTarget
          followReply.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48
        }}>
        {messages.map((message, i) => message.role === 'user'
          ? <div key={i} className="question">{message.content}</div>
          : <Answer key={i} content={message.content} />)}
        {partial ? <Answer content={partial} writing /> : pending && <div className="pending" role="status">
          <span className="jarvis-mark" aria-hidden="true" />
          {slow ? 'Waiting for Ollama. The first reply can take a minute or two.' : 'Thinking…'}
        </div>}
        <div ref={bottom} />
      </section>}

      <div className="controls">
        {error && <div className="warning" role="alert">
          {error}<button onClick={connect}><RefreshCw size={14} />Reconnect</button>
        </div>}
        <form onSubmit={e => { e.preventDefault(); void submit() }}>
          <textarea ref={input} rows={1} value={draft} maxLength={32000}
            placeholder="Message JARVIS…" aria-label="Message JARVIS"
            readOnly={pending}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing &&
                (settings.sendWithEnter || e.ctrlKey)) {
                e.preventDefault()
                void submit()
              }
            }} />
          <div className="toolbar">
            <ModelPicker models={catalog?.models} model={model} pending={pending}
              checking={checking} onOpen={connect} onSelect={selectModel} />
            <button type="submit" aria-label="Send message"
              title={settings.sendWithEnter ? 'Send message (Enter)' : 'Send message (Ctrl + Enter)'}
              disabled={!model || !draft.trim() || pending || checking}><ArrowUp size={21} strokeWidth={2.3} /></button>
          </div>
        </form>
      </div>
    </main>
    <footer><LockKeyhole size={13} />Local session<span>·</span>Chat clears on refresh</footer>

    <SettingsPage open={settingsOpen} onBack={backToChat} name={name}
      settings={settings} update={update} persistent={persistent}
      greeting={greeting()} model={model} />
    <dialog className="confirm-chat" ref={dialog} aria-labelledby="confirm-title">
      <h2 id="confirm-title">Start a new chat?</h2>
      <p>This will clear the current conversation and draft.</p>
      <div>
        <button onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="confirm" onClick={clearChat}>Start new chat</button>
      </div>
    </dialog>
  </>
}
