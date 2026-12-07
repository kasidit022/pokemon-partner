import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/mitr/400.css'
import '@fontsource/mitr/500.css'
import '@fontsource/mitr/600.css'
import './styles.css'
import App from './App'
import { store } from './store'
import * as E from './engine/engine'

// test hook: open the app with #debug to reach the store from the console
if (location.hash === '#debug') Object.assign(window, { __pp: { store, E } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
