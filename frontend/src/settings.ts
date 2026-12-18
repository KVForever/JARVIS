import { useLayoutEffect, useState } from 'react'
import tabIcon from './assets/jarvis-icon.svg?raw'

export const accents = ['Cyan', 'Blue', 'Violet', 'Mint', 'Amber'] as const
export const tones = {
  Professional: 'Use my name without a title or nickname.',
  Formal: 'JARVIS may use “Sir” when appropriate.',
  Friendly: 'JARVIS may use “Buddy” when appropriate.',
  Casual: 'JARVIS may use “Boss” when appropriate.',
}

export type Settings = {
  displayName: string | null
  tone: keyof typeof tones
  sendWithEnter: boolean
  stream: boolean
  theme: 'light' | 'dark'
  accent: typeof accents[number]
  animate: boolean
}

const key = 'jarvis.settings'
const defaults: Settings = {
  displayName: null, tone: 'Professional', sendWithEnter: true,
  stream: false, theme: 'dark', accent: 'Cyan', animate: true,
}

function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    return {
      displayName: typeof saved.displayName === 'string' ? saved.displayName.slice(0, 80) : null,
      tone: Object.hasOwn(tones, saved.tone) ? saved.tone : defaults.tone,
      sendWithEnter: saved.sendWithEnter !== false,
      stream: saved.stream === true,
      theme: saved.theme === 'light' ? 'light' : 'dark',
      accent: accents.includes(saved.accent) ? saved.accent : defaults.accent,
      animate: saved.animate !== false,
    }
  } catch {
    return defaults
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings)
  const [persistent, setPersistent] = useState(true)
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = settings.theme
    root.dataset.accent = settings.accent
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content', settings.theme === 'light' ? '#f5f8fc' : '#060a12',
    )
    try {
      localStorage.setItem(key, JSON.stringify(settings))
      setPersistent(true)
    } catch {
      setPersistent(false)
    }
  }, [settings])

  useLayoutEffect(() => {
    // Favicons load in a separate document and cannot inherit the page's CSS variables.
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    const svg = tabIcon.replace('currentColor', accent)
    document.querySelector('link[rel="icon"]')?.setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent(svg))
  }, [settings.theme, settings.accent])

  function update(changes: Partial<Settings>) {
    setSettings(current => ({ ...current, ...changes }))
  }
  return { settings, update, persistent }
}
