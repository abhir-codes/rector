import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

// Pick the native look before the first paint.
document.documentElement.dataset['platform'] = window.rector.platform === 'darwin' ? 'mac' : 'win'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
