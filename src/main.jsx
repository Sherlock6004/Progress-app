import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Tarayıcıdan "bu verileri otomatik silme" talebi.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist()
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)