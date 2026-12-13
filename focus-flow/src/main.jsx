import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { initPwaInstall } from './pwa-install'
import './index.css'

// Capture the browser's install prompt before React mounts.
initPwaInstall()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
