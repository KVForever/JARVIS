import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/theme.scss'
import { App } from './App'
import './styles/chat.scss'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
