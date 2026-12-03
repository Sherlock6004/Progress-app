import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Kalıcı depolama talebi. Sonucu ne olursa olsun uygulamayı etkilemez:
// - async çalışır, render'ı beklemez
// - hata fırlatsa bile try/catch yakalar
async function requestPersistentStorage() {
  try {
    if (!navigator.storage?.persist) return

    // Zaten kalıcıysa tekrar istemeye gerek yok (Firefox'ta gereksiz izin penceresini de önler).
    if (await navigator.storage.persisted()) return

    const granted = await navigator.storage.persist()
    if (!granted) {
      console.info(
        'Kalıcı depolama verilmedi. Veriler yine kaydedilir, ancak disk çok dolarsa tarayıcı silebilir.'
      )
    }
  } catch (error) {
    console.warn('Kalıcı depolama talebi başarısız oldu:', error)
  }
}

requestPersistentStorage()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)