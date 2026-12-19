import { useRef, useState } from 'react'
import Modal from '../common/Modal.jsx'
import {
  MAX_BACKUP_BYTES,
  exportBackupPayload,
  getCurrentDatabaseSummary,
  getLastBackupAt,
  inspectBackupFile,
  inspectBackupText,
  restoreBackupPayload,
  setLastBackupAt,
} from '../../services/backupService.js'
import {
  RUNTIME_PLATFORM,
  exportBackupFile,
  getRuntimePlatform,
  pickBackupFileNative,
} from '../../services/fileTransferService.js'

function formatDateTime(isoString) {
  if (!isoString) return 'Henüz yedek alınmadı'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString
  return date.toLocaleString('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function parseInspectErrors(error) {
  const msg = error?.message || 'Dosya doğrulanamadı.'
  const prefix = 'Yedek doğrulama başarısız: '
  if (msg.startsWith(prefix)) {
    return msg
      .slice(prefix.length)
      .split('; ')
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return [msg]
}

export default function BackupModal({ open, onClose, onRestored }) {
  const [busy, setBusy] = useState(false)

  function handleClose() {
    if (busy) return
    onClose()
  }

  return (
    <Modal open={open} onClose={handleClose} title="Yedekle ve Geri Yükle" dismissible={!busy}>
      {open && (
        <BackupPanel onBusyChange={setBusy} onClose={handleClose} onRestored={onRestored} />
      )}
    </Modal>
  )
}

export function BackupPanel({ onBusyChange, onClose, onRestored }) {
  const fileInputRef = useRef(null)
  const inspectingRef = useRef(false)
  const platform = getRuntimePlatform()

  const [lastBackupAt, setLastBackupState] = useState(() => getLastBackupAt())
  const [exporting, setExporting] = useState(false)
  const [exportNotice, setExportNotice] = useState(null)
  const [exportError, setExportError] = useState(null)

  const [inspecting, setInspecting] = useState(false)
  const [inspectResult, setInspectResult] = useState(null)
  const [currentSummary, setCurrentSummary] = useState(null)
  const [inspectErrors, setInspectErrors] = useState([])

  const [confirmed, setConfirmed] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [restoreSuccess, setRestoreSuccess] = useState(null)
  const [restoreError, setRestoreError] = useState(null)

  const busy = exporting || inspecting || restoring

  function setBusyFlag(setter, value) {
    setter(value)
    onBusyChange?.(value)
  }

  async function handleExport() {
    setExportError(null)
    setExportNotice(null)
    setBusyFlag(setExporting, true)
    try {
      const payload = await exportBackupPayload()
      const result = await exportBackupFile(payload)
      if (result.cancelled) {
        setExportNotice('Yedek kaydetme işlemi iptal edildi.')
        return
      }
      const now = new Date().toISOString()
      setLastBackupAt(now)
      setLastBackupState(now)
      if (result.platform === RUNTIME_PLATFORM.DESKTOP && result.path) {
        setExportNotice(`Yedek dosyası kaydedildi: ${result.path}`)
      } else if (result.platform === RUNTIME_PLATFORM.ANDROID) {
        setExportNotice(
          'Yedek dosyası hazırlandı ve paylaşım menüsü açıldı. Dosyayı güvenli bir konuma kaydedin.'
        )
      } else {
        setExportNotice(
          'Yedek dosyası indirmesi tarayıcıda tetiklendi. Dosyanın cihazınıza kaydedildiğinden emin olun.'
        )
      }
    } catch (err) {
      setExportError(err?.message || 'Yedek oluşturulurken bir hata oluştu.')
    } finally {
      setBusyFlag(setExporting, false)
    }
  }

  function resetInspectState() {
    setInspectResult(null)
    setCurrentSummary(null)
    setInspectErrors([])
    setConfirmed(false)
    setRestoreSuccess(null)
    setRestoreError(null)
  }

  async function handleFileChange(event) {
    if (busy || inspectingRef.current) {
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    const file = event.target.files?.[0]
    if (!file) return

    if (file.size > MAX_BACKUP_BYTES) {
      const sizeMb = (Math.ceil((file.size / (1024 * 1024)) * 100) / 100).toFixed(2)
      resetInspectState()
      setInspectErrors([`Dosya boyutu 10 MB limitini aşıyor (seçilen dosya: ${sizeMb} MB).`])
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    inspectingRef.current = true
    resetInspectState()
    setBusyFlag(setInspecting, true)

    try {
      const inspection = await inspectBackupFile(file)
      const current = await getCurrentDatabaseSummary()
      // validatedData referansını kopyalamadan/bozmadan doğrudan sakla (WeakSet + deepFreeze mührü korunur).
      setInspectResult({
        fileName: file.name,
        validatedData: inspection.validatedData,
        meta: inspection.meta,
        summary: inspection.summary,
      })
      setCurrentSummary(current)
    } catch (err) {
      setInspectErrors(parseInspectErrors(err))
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      inspectingRef.current = false
      setBusyFlag(setInspecting, false)
    }
  }

  async function handleNativePick() {
    if (busy || inspectingRef.current) return
    inspectingRef.current = true
    resetInspectState()
    setBusyFlag(setInspecting, true)
    try {
      const picked = await pickBackupFileNative()
      if (picked.useFileInput) {
        fileInputRef.current?.click()
        return
      }
      if (picked.cancelled) return
      const inspection = inspectBackupText(picked.text, picked.fileName, picked.byteSize)
      const current = await getCurrentDatabaseSummary()
      setInspectResult({
        fileName: picked.fileName,
        validatedData: inspection.validatedData,
        meta: inspection.meta,
        summary: inspection.summary,
      })
      setCurrentSummary(current)
    } catch (err) {
      setInspectErrors(parseInspectErrors(err))
    } finally {
      inspectingRef.current = false
      setBusyFlag(setInspecting, false)
    }
  }

  async function handleRestore() {
    if (!inspectResult?.validatedData || !confirmed || busy) return

    setRestoreError(null)
    setRestoreSuccess(null)
    setBusyFlag(setRestoring, true)

    try {
      await restoreBackupPayload(inspectResult.validatedData)
      // Aktif görünümü ve yerel filtre/taslak durumlarını yeni veritabanıyla tazele.
      onRestored?.()
      setRestoreSuccess('Geri yükleme başarıyla tamamlandı. Tüm verileriniz güncellendi.')
      setInspectResult(null)
      setCurrentSummary(null)
      setConfirmed(false)
    } catch (err) {
      setRestoreError(
        err?.message || 'Geri yükleme sırasında hata oluştu. Mevcut verileriniz korundu.'
      )
    } finally {
      setBusyFlag(setRestoring, false)
    }
  }

  const comparisonRows =
    inspectResult && currentSummary
      ? [
          { label: 'Kategoriler', current: currentSummary.categories, incoming: inspectResult.summary.categories },
          { label: 'Görevler (Toplam)', current: currentSummary.tasksTotal, incoming: inspectResult.summary.tasksTotal },
          {
            label: 'Aktif / Havuz / Arşiv',
            current: `${currentSummary.tasksActive} / ${currentSummary.tasksBacklog} / ${currentSummary.tasksArchived}`,
            incoming: `${inspectResult.summary.tasksActive} / ${inspectResult.summary.tasksBacklog} / ${inspectResult.summary.tasksArchived}`,
          },
          { label: 'Alt Görevler', current: currentSummary.subtasks, incoming: inspectResult.summary.subtasks },
          { label: 'Hedefler', current: currentSummary.goals, incoming: inspectResult.summary.goals },
          { label: 'Kilometre Taşları', current: currentSummary.milestones, incoming: inspectResult.summary.milestones },
          { label: 'Projeler', current: currentSummary.projects, incoming: inspectResult.summary.projects },
          { label: 'Alışkanlıklar', current: currentSummary.habits, incoming: inspectResult.summary.habits },
          { label: 'Alışkanlık Kayıtları', current: currentSummary.habitLogs, incoming: inspectResult.summary.habitLogs },
          { label: 'Günlük Planlar', current: currentSummary.dailyPlans, incoming: inspectResult.summary.dailyPlans },
          { label: 'Notlar ve Fikirler', current: currentSummary.notes, incoming: inspectResult.summary.notes },
          { label: 'Harekete Geçme', current: currentSummary.takingActions, incoming: inspectResult.summary.takingActions },
          { label: 'İlerleme Kayıtları', current: currentSummary.progressLogs, incoming: inspectResult.summary.progressLogs },
          { label: 'Aktivite Günleri', current: currentSummary.activityLogs, incoming: inspectResult.summary.activityLogs },
        ]
      : []

  return (
    <div className="space-y-6 text-sm">
      {/* BÖLÜM 1: YEDEKLEME (EXPORT) */}
      <section className="rounded-xl border border-leaf-200 bg-paper p-4 space-y-3">
        <div>
          <h3 className="font-semibold text-forest-900">Yedek Al (Dışa Aktar)</h3>
          <p className="mt-1 text-xs text-ink-soft">
            Son yedekleme:{' '}
            <span className="font-medium text-ink">{formatDateTime(lastBackupAt)}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={busy}
          className="w-full min-h-11 rounded-lg bg-forest-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-forest-900 disabled:opacity-60"
        >
          {exporting ? 'Yedek hazırlanıyor…' : 'JSON Yedeği Dışa Aktar'}
        </button>

        {exportNotice && (
          <p
            role="status"
            className="rounded-lg border border-leaf-200 bg-leaf-100/70 px-3 py-2 text-xs text-forest-900 break-words"
          >
            {exportNotice}
          </p>
        )}

        {exportError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {exportError}
          </p>
        )}
      </section>

      {/* BÖLÜM 2: GERİ YÜKLEME (RESTORE) */}
      <section className="rounded-xl border border-leaf-200 bg-white p-4 space-y-4">
        <div>
          <h3 className="font-semibold text-forest-900">Yedekten Geri Yükle</h3>
          <p className="mt-1 text-xs text-ink-soft">
            Daha önce aldığınız <code className="font-mono">.json</code> yedek dosyasını seçin
            (v2, v3 ve v4 yedekleri desteklenir · en fazla 10 MB).
          </p>
        </div>

        <div>
          {platform === RUNTIME_PLATFORM.DESKTOP ? (
            <button
              type="button"
              onClick={handleNativePick}
              disabled={busy}
              className="flex min-h-11 w-full items-center justify-center rounded-lg border border-dashed border-forest-700 bg-paper px-4 py-2.5 text-center text-sm font-medium text-forest-900 transition-colors hover:bg-leaf-100 disabled:opacity-60"
            >
              {inspecting ? 'Dosya doğrulanıyor…' : 'JSON Yedek Dosyası Seç'}
            </button>
          ) : (
            <label
              htmlFor="backup-file-input"
              className={`flex min-h-11 w-full items-center justify-center rounded-lg border border-dashed border-forest-700 bg-paper px-4 py-2.5 text-center text-sm font-medium text-forest-900 transition-colors ${
                busy ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-leaf-100'
              }`}
            >
              {inspecting ? 'Dosya doğrulanıyor…' : 'JSON Yedek Dosyası Seç'}
            </label>
          )}
          <input
            id="backup-file-input"
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            disabled={busy}
            className="sr-only"
          />
        </div>

        {inspectErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-1.5"
          >
            <p className="font-semibold">Doğrulama başarısız:</p>
            <ul className="list-disc pl-4 space-y-1">
              {inspectErrors.map((err, idx) => (
                <li key={idx} className="break-words">
                  {err}
                </li>
              ))}
            </ul>
          </div>
        )}

        {inspectResult && currentSummary && (
          <div className="space-y-4">
            <div className="rounded-lg border border-leaf-200 bg-leaf-100/50 px-3 py-2 text-xs text-forest-900">
              <p className="font-semibold break-all">Doğrulandı: {inspectResult.fileName}</p>
              <p className="mt-0.5 text-ink-soft">
                Yedek tarihi: {formatDateTime(inspectResult.meta.exportedAt)} · Format v
                {inspectResult.meta.backupFormatVersion} / Şema v
                {inspectResult.meta.dbSchemaVersion}
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border border-leaf-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-paper text-ink-soft">
                  <tr>
                    <th className="px-3 py-2 font-medium">Veri</th>
                    <th className="px-3 py-2 font-medium text-right">Mevcut</th>
                    <th className="px-3 py-2 font-medium text-right">Yedek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-leaf-100">
                  {comparisonRows.map((row) => (
                    <tr key={row.label}>
                      <td className="px-3 py-2 text-ink">{row.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-soft">
                        {row.current}
                      </td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums text-forest-900">
                        {row.incoming}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              role="note"
              className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
            >
              <p className="font-semibold">Dikkat: Geri döndürülemez işlem</p>
              <p className="mt-1">
                Geri yükleme başlatıldığında mevcut tüm verileriniz kalıcı olarak silinir ve
                yukarıdaki yedek dosyasındaki verilerle değiştirilir.
              </p>
            </div>

            <label className="flex min-h-11 items-start gap-3 py-1.5 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                disabled={restoring}
                className="mt-0.5 h-5 w-5 shrink-0 accent-forest-800"
              />
              <span>
                Mevcut verilerimin tamamen silinip seçilen yedek dosyasındaki verilerle
                değiştirileceğini onaylıyorum.
              </span>
            </label>

            <button
              type="button"
              onClick={handleRestore}
              disabled={!confirmed || busy}
              className="w-full min-h-11 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-800 disabled:opacity-50"
            >
              {restoring ? 'Geri yükleniyor… Lütfen bekleyin' : 'Mevcut Verileri Sil ve Geri Yükle'}
            </button>
          </div>
        )}

        {restoreError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {restoreError}
          </p>
        )}

        {restoreSuccess && (
          <div
            role="status"
            className="rounded-lg border border-leaf-200 bg-leaf-100 px-3 py-2.5 text-xs font-medium text-forest-900 space-y-2"
          >
            <p>{restoreSuccess}</p>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-md bg-forest-800 px-4 py-2 text-xs font-medium text-white hover:bg-forest-900"
              >
                Kapat
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
