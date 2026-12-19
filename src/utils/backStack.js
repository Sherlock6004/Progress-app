// src/utils/backStack.js
// Android geri tuşu (Web/PWA popstate + Capacitor @capacitor/app backButton) için geri yığını.
//
// Açılan her katman (modal, çekmece, arama, ana panel dışındaki görünüm) tarayıcı geçmişine
// TEK bir kayıt ekler. Geri tuşuna basılınca en üstteki katman kapanır; uygulama hemen kapanmaz.
// - onBack() === false dönerse (ör. geri yükleme sürerken) kapanma engellenir ve kayıt korunur.
// - Programatik kapatmalar (ör. çekmece kapanırken yeni sekmeye geçiş) ignoredPops ve
//   replaceState ile senkronize edilir; böylece üstteki yeni sekme asla yanlışlıkla kapanmaz.
// - release() mikro-görevle ertelenir; React StrictMode çift-etkilerinde geçmiş kaymaz.

const stack = []
let nextId = 1
let pendingBacks = 0
let backScheduled = false
let ignoredPops = 0
let listening = false
let capacitorAttached = false

function flushPendingBacks() {
  backScheduled = false
  if (pendingBacks <= 0) return
  const steps = pendingBacks
  pendingBacks = 0
  if (typeof window !== 'undefined' && window.history?.go) {
    ignoredPops += 1
    window.history.go(-steps)
  }
}

function scheduleBack() {
  pendingBacks += 1
  if (backScheduled) return
  backScheduled = true
  queueMicrotask(flushPendingBacks)
}

function handlePopState(event) {
  if (ignoredPops > 0) {
    ignoredPops -= 1
    // Programatik geri dönüş sonrası mevcut en üst katmanın state kimliğini eşitle.
    if (stack.length > 0 && typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({ progressBackId: stack[stack.length - 1].id }, '')
    }
    return
  }

  if (stack.length === 0) return
  const stateId = event.state?.progressBackId ?? null
  const top = stack[stack.length - 1]

  if (top.id === stateId) return

  const entry = stack.pop()
  if (entry.onBack() === false) {
    stack.push(entry)
    window.history.pushState({ progressBackId: entry.id }, '')
  }
}

function ensureListener() {
  if (listening || typeof window === 'undefined') return
  window.addEventListener('popstate', handlePopState)
  listening = true
}

/**
 * Android Capacitor donanım geri tuşunu aynı geri yığınına bağlar.
 * Katman varsa en üst katmanı kapatır; kök ekrandaysa uygulamadan güvenli çıkış yapar.
 */
export async function attachCapacitorBackHandler() {
  if (capacitorAttached || typeof window === 'undefined') return
  if (typeof window.Capacitor?.isNativePlatform !== 'function' || !window.Capacitor.isNativePlatform()) {
    return
  }
  capacitorAttached = true
  try {
    const { App } = await import('@capacitor/app')
    await App.addListener('backButton', () => {
      if (stack.length > 0) {
        window.history.back()
      } else {
        App.exitApp()
      }
    })
  } catch {
    capacitorAttached = false
  }
}

/**
 * Geri tuşuyla kapatılabilecek bir katman kaydeder.
 * @param {() => (boolean|void)} onBack - Geri tuşuna basıldığında çağrılır; false dönerse iptal edilir.
 * @returns {() => void} release - Katman arayüzden kapatıldığında çağrılmalıdır.
 */
export function pushBackEntry(onBack) {
  if (typeof window === 'undefined' || !window.history?.pushState) return () => {}
  ensureListener()
  const entry = { id: nextId++, onBack }
  stack.push(entry)

  if (pendingBacks > 0) {
    pendingBacks -= 1
    window.history.replaceState({ progressBackId: entry.id }, '')
  } else {
    window.history.pushState({ progressBackId: entry.id }, '')
  }

  return function release() {
    const index = stack.indexOf(entry)
    if (index === -1) return
    stack.splice(index, 1)
    scheduleBack()
  }
}
