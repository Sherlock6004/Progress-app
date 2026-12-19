import { useEffect, useState } from 'react'
import { HardDrive, ShieldCheck } from 'lucide-react'
import { BackupPanel } from '../components/backup/BackupModal.jsx'
import { APP_VERSION } from '../services/backupService.js'
import { RUNTIME_PLATFORM, getRuntimePlatform } from '../services/fileTransferService.js'

const PLATFORM_LABELS = {
  [RUNTIME_PLATFORM.WEB]: 'Web / PWA (Tarayıcı Yerel Depolama)',
  [RUNTIME_PLATFORM.DESKTOP]: 'Windows Masaüstü (Tauri / WebView2)',
  [RUNTIME_PLATFORM.ANDROID]: 'Android Uygulaması (Capacitor WebView)',
}

export default function Settings({ onDataRestored }) {
  const platform = getRuntimePlatform()
  const [persisted, setPersisted] = useState(null)
  const [requesting, setRequesting] = useState(false)

  useEffect(() => {
    let active = true
    async function checkStorage() {
      try {
        if (!navigator.storage?.persisted) {
          if (active) setPersisted('unsupported')
          return
        }
        const ok = await navigator.storage.persisted()
        if (active) setPersisted(ok ? 'granted' : 'not-granted')
      } catch {
        if (active) setPersisted('unsupported')
      }
    }
    checkStorage()
    return () => {
      active = false
    }
  }, [])

  async function requestPersistence() {
    if (!navigator.storage?.persist) return
    setRequesting(true)
    try {
      const granted = await navigator.storage.persist()
      setPersisted(granted ? 'granted' : 'not-granted')
    } finally {
      setRequesting(false)
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-forest-900">Ayarlar ve Yedekleme</h1>
        <p className="mt-1 text-sm text-ink-soft">
          PROGRESS {APP_VERSION} — tamamen yerel (local-first) kişisel yaşam yönetim sistemi.
        </p>
      </header>

      {/* Depolama ve Platform Bilgisi */}
      <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-3">
        <div className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-forest-800" />
          <h2 className="text-base font-semibold text-forest-900">
            Yerel Depolama ve Cihazlar Arası Aktarım
          </h2>
        </div>

        <dl className="grid gap-3 rounded-lg bg-paper p-3 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-ink-soft">Çalışma Ortamı</dt>
            <dd className="mt-0.5 font-semibold text-forest-900">{PLATFORM_LABELS[platform]}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">Kalıcı Depolama Durumu</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-semibold text-forest-900">
              {persisted === 'granted' && (
                <span className="inline-flex items-center gap-1 text-forest-800">
                  <ShieldCheck className="h-4 w-4" />
                  Kalıcı (Korunuyor)
                </span>
              )}
              {persisted === 'not-granted' && (
                <>
                  <span className="text-amber-800">Standart (Tarayıcı Yönetimli)</span>
                  <button
                    type="button"
                    disabled={requesting}
                    onClick={requestPersistence}
                    className="rounded-md bg-leaf-100 px-2.5 py-1 text-xs font-medium text-forest-900 hover:bg-leaf-200"
                  >
                    Kalıcılık İste
                  </button>
                </>
              )}
              {persisted === 'unsupported' && (
                <span className="text-ink-soft">Bu ortamda otomatik yönetilir</span>
              )}
              {persisted === null && <span className="text-ink-soft">Kontrol ediliyor…</span>}
            </dd>
          </div>
        </dl>

        <p className="text-xs leading-relaxed text-ink-soft">
          Web/PWA, Windows Masaüstü ve Android sürümlerinin her biri kendi cihazında yalıtılmış
          yerel <strong>IndexedDB</strong> veritabanını kullanır; bulut eşitleme veya hesap
          sistemi yoktur. Cihazlar arasında veri taşımak veya güvenle saklamak için aşağıdaki{' '}
          <strong>JSON Yedekle / Geri Yükle</strong> akışını kullanabilirsin.
        </p>
      </section>

      {/* Yedekle & Geri Yükle Paneli */}
      <BackupPanel onRestored={onDataRestored} />
    </div>
  )
}
