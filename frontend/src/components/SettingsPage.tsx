import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft, AudioLines, Brain, Check, ChevronDown, Cpu, Download, Eye,
  MessageSquareText, Moon, Play, Plug, ShieldCheck, SlidersHorizontal, Sun,
} from 'lucide-react'
import { Core } from './Core'
import { accents, tones, type Settings } from '../settings'
import '../styles/settings.scss'

const sections = [
  { label: 'General', icon: SlidersHorizontal },
  { label: 'Personality', icon: MessageSquareText },
  { label: 'Voice & audio', icon: AudioLines },
  { label: 'Models', icon: Cpu },
  { label: 'Memory', icon: Brain },
  { label: 'Integrations', icon: Plug },
  { label: 'Privacy & security', icon: ShieldCheck },
] as const

type Section = typeof sections[number]['label']
type Props = {
  open: boolean
  onBack: () => void
  name?: string
  greeting: string
  model?: string
  settings: Settings
  update: (changes: Partial<Settings>) => void
  persistent: boolean
}

function Group({ title, children, active = false }: { title: string; children: ReactNode; active?: boolean }) {
  return <fieldset disabled={!active}>
    <legend>{title}</legend>
    {children}
  </fieldset>
}

function Row({ label, detail, children }: { label: string; detail?: string; children: ReactNode }) {
  return <div className="setting-row" role="group" aria-label={label}>
    <div>
      <div className="setting-label">{label}</div>
      {detail && <p>{detail}</p>}
    </div>
    {children}
  </div>
}

function Toggle({ label, detail, on = false, onChange }: {
  label: string; detail: string; on?: boolean; onChange?: (checked: boolean) => void
}) {
  return <Row label={label} detail={detail}>
    <input type="checkbox" role="switch" aria-label={label} checked={on}
      onChange={event => onChange?.(event.target.checked)} />
  </Row>
}

function Choice({ children }: { children: ReactNode }) {
  return <button className="setting-choice" type="button">
    <span>{children}</span><ChevronDown size={15} />
  </button>
}

function Preferences({ section, name, model, greeting, open, settings, update }:
  Omit<Props, 'onBack' | 'persistent'> & { section: Section }) {
  switch (section) {
    case 'General':
      return <>
        <div className="greeting-preview">
          <div>
            <small>Greeting preview</small>
            <p>{greeting}{name && <>, <span>{name}</span></>}</p>
          </div>
          <Core paused={!open} settings={settings} />
        </div>
        <Group title="Chat" active>
          <Row label="Display name" detail="Your name. Personality controls titles and nicknames.">
            <input type="text" aria-label="Display name" maxLength={80} autoComplete="name"
              value={settings.displayName ?? name ?? ''} placeholder="Your name"
              onChange={event => update({ displayName: event.target.value })}
              onBlur={event => update({ displayName: event.target.value.trim() })} />
          </Row>
          <Toggle label="Send with Enter" on={settings.sendWithEnter}
            detail={settings.sendWithEnter ? 'Use Shift + Enter for a new line.' : 'Enter adds a line. Use Ctrl + Enter to send.'}
            onChange={sendWithEnter => update({ sendWithEnter })} />
          <Toggle label="Stream replies" detail="Show each reply as JARVIS writes it."
            on={settings.stream} onChange={stream => update({ stream })} />
        </Group>
        <Group title="Appearance" active>
          <Row label="Theme">
            <div className="theme-options">
              <button type="button" aria-pressed={settings.theme === 'light'} onClick={() => update({ theme: 'light' })}>
                <Sun size={15} />Light
              </button>
              <button type="button" aria-pressed={settings.theme === 'dark'} onClick={() => update({ theme: 'dark' })}>
                <Moon size={15} />Dark
              </button>
            </div>
          </Row>
          <Row label="Accent color">
            <div className="accent-options">
              {accents.map(color =>
                <button type="button" aria-label={color} key={color} title={color}
                  data-color={color} aria-pressed={settings.accent === color} onClick={() => update({ accent: color })}>
                  {settings.accent === color && <Check size={14} strokeWidth={3} />}
                </button>)}
            </div>
          </Row>
          <Toggle label="Animate the core" detail="Animate the sphere in chat and settings."
            on={settings.animate} onChange={animate => update({ animate })} />
        </Group>
      </>
    case 'Personality':
      return <>
        <Group title="Conversation style" active>
          <Row label="Tone" detail={tones[settings.tone]}>
            <select aria-label="Tone" value={settings.tone}
              onChange={event => update({ tone: event.target.value as Settings['tone'] })}>
              {Object.keys(tones).map(tone => <option key={tone}>{tone}</option>)}
            </select>
          </Row>
        </Group>
        <Group title="Response preferences · Preview only">
          <Row label="Response length"><Choice>Concise</Choice></Row>
          <Toggle label="Dry humor" detail="Use occasional understated humor." on />
          <Toggle label="Constructive feedback" detail="Point out trade-offs and suggest alternatives." on />
        </Group>
        <Group title="Personal instructions · Preview only">
          <label className="instructions">How should JARVIS respond?
            <textarea rows={4} readOnly value="Be calm, precise and respectful. Give a short answer first and expand when asked. Be clear when you’re unsure." />
          </label>
          <Row label="Personality profile" detail="Apply the same instructions across models.">
            <button type="button">Edit profile</button>
          </Row>
        </Group>
      </>
    case 'Voice & audio':
      return <>
        <Group title="Speech">
          <Row label="Voice"><Choice>British male</Choice></Row>
          <Row label="Speaking speed">
            <div className="speed-preview"><input type="range" aria-label="Speaking speed" defaultValue="50" />1.0×</div>
          </Row>
          <Row label="Voice sample"><button type="button"><Play size={14} />Play sample</button></Row>
          <Toggle label="Silent mode" detail="Keep answers on screen without reading them aloud." on />
        </Group>
        <Group title="Microphone">
          <Row label="Input device"><Choice>System default</Choice></Row>
          <Row label="Activation"><Choice>Push to talk</Choice></Row>
          <Toggle label="Wake word" detail="Listen for “Jarvis” to start a conversation." />
          <Toggle label="Allow interruptions" detail="Stop speaking when you start talking." />
          <Toggle label="Noise reduction" detail="Filter background sounds and echoes." />
        </Group>
      </>
    case 'Models':
      return <>
        <Group title="Local inference">
          <Row label="Default model" detail="Use the first available Ollama chat model."><Choice>Automatic</Choice></Row>
          <Row label="Current model"><span className="model-value">{model || 'Unavailable'}</span></Row>
          <Row label="Installed models"><button type="button">Manage models</button></Row>
        </Group>
        <Group title="Cloud providers">
          <Toggle label="Allow cloud requests" detail="Ask for approval before sharing a prompt with a cloud provider." />
          <Row label="OpenAI"><button type="button">Connect</button></Row>
          <Row label="Anthropic"><button type="button">Connect</button></Row>
        </Group>
      </>
    case 'Memory':
      return <>
        <Group title="Conversation history">
          <Toggle label="Save chats locally" detail="Keep conversations on this computer after a refresh." />
          <Row label="Keep history for"><Choice>30 days</Choice></Row>
        </Group>
        <Group title="Long-term memory">
          <Toggle label="Remember preferences" detail="Use personal details and preferences across chats." />
          <Toggle label="Search project documents" detail="Use indexed files from approved folders for context." />
          <Row label="Saved memories" detail="Review, edit or remove individual memories."><button type="button">Manage</button></Row>
          <Row label="Export memories"><button type="button"><Download size={15} />Export</button></Row>
          <Row label="Delete all memories"><button type="button" className="caution">Delete all</button></Row>
        </Group>
      </>
    case 'Integrations':
      return <>
        <Group title="Apps and services">
          {['Gmail', 'Outlook', 'Google Calendar', 'Obsidian', 'Blender', 'YouTube', 'Home Assistant'].map(app =>
            <Row key={app} label={app}><button type="button">Connect</button></Row>)}
        </Group>
        <Group title="Local access">
          <Row label="Approved folders" detail="Limit file access to selected directories."><button type="button">Manage folders</button></Row>
        </Group>
      </>
    case 'Privacy & security':
      return <>
        <Group title="Permissions">
          <Row label="Reversible actions" detail="Creating notes and drafts."><Choice>Ask first</Choice></Row>
          <Row label="External actions" detail="Sending messages or posting online."><Choice>Always confirm</Choice></Row>
          <Row label="Destructive actions" detail="Deleting or overwriting files."><Choice>Always confirm</Choice></Row>
          <Row label="Sensitive system changes"><Choice>Blocked</Choice></Row>
        </Group>
        <Group title="Access and activity">
          <Toggle label="Remote access" detail="Allow approved devices to connect over a private network." />
          <Row label="Paired devices"><button type="button">Review devices</button></Row>
          <Row label="Activity log" detail="Review tool requests, approvals and results."><button type="button">View log</button></Row>
        </Group>
      </>
  }
}

export function SettingsPage({ open, onBack, persistent, ...preferences }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [section, setSection] = useState<Section>('General')
  const SectionIcon = sections.find(item => item.label === section)!.icon

  function navigate(label: Section) {
    setSection(label)
    scroll.current?.scrollTo(0, 0)
  }

  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])

  return <dialog ref={dialog} className="settings-page" aria-labelledby="settings-title"
    onCancel={event => { event.preventDefault(); onBack() }}>
    <header>
      <div className="brand jarvis-mark" role="img" aria-label="JARVIS" />
      <button type="button" className="back-to-chat" onClick={onBack}>
        <ArrowLeft size={17} />Back to chat
      </button>
    </header>
    <div className="settings-scroll" ref={scroll}>
      <div className="settings-layout">
        <aside>
          <h1 id="settings-title">Settings</h1>
          <nav aria-label="Settings sections">
            {sections.map(({ label, icon: Icon }) =>
              <button key={label} type="button" aria-current={section === label ? 'page' : undefined}
                onClick={() => navigate(label)}>
                <Icon size={18} />{label}
              </button>)}
          </nav>
          <div className="section-picker">
            <SectionIcon size={18} />
            <select aria-label="Settings section" value={section}
              onChange={event => navigate(event.target.value as Section)}>
              {sections.map(({ label }) => <option key={label}>{label}</option>)}
            </select>
            <ChevronDown size={17} />
          </div>
        </aside>
        <section className="preferences" aria-labelledby="section-title">
          <div className="section-heading">
            <h2 id="section-title">{section}</h2>
            {section === 'General' || section === 'Personality'
              ? <span><Check size={15} />{persistent ? 'Saved locally' : 'This tab only'}</span>
              : <span><Eye size={15} />Preview only</span>}
          </div>
          <Preferences section={section} open={open} {...preferences} />
        </section>
      </div>
    </div>
  </dialog>
}
