import { useRef } from 'react'
import { Check, ChevronDown, Cpu, Download } from 'lucide-react'
import type { LocalModel } from '../services/chat'

type Props = {
  models?: LocalModel[]
  model?: string
  pending: boolean
  checking: boolean
  onOpen: () => void
  onSelect: (name: string) => void
}

export function ModelPicker({ models, model, pending, checking, onOpen, onSelect }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const label = model || (checking ? 'Checking models…' : 'Choose model')

  return <>
    <button type="button" className="model-trigger" popoverTarget="model-picker"
      title="Select an Ollama model" disabled={pending}>
      <Cpu size={16} /><span>{label}</span><ChevronDown size={15} />
    </button>
    <div id="model-picker" ref={panel} popover="auto" role="group" aria-label="Ollama models"
      onToggle={event => {
        if (event.newState === 'open' && !checking) onOpen()
      }}>
      <h2>Installed models</h2>
      <div className="model-options">
        {checking ? <p role="status">Checking installed models…</p>
          : !models ? <p>Couldn’t load models. Reconnect to try again.</p>
          : !models.length ? <p>No local models installed.</p>
          : models.map(item =>
            <button key={item.name} type="button" disabled={!item.chat}
              aria-pressed={item.name === model} onClick={() => {
                panel.current?.hidePopover()
                onSelect(item.name)
              }}>
              <span>{item.name}</span>
              {!item.chat && <small>No chat support</small>}
              {item.name === model && <Check size={16} />}
            </button>
          )}
      </div>
      <button className="download" type="button" disabled>
        <Download size={15} />Download more models<small>Coming soon</small>
      </button>
    </div>
  </>
}
