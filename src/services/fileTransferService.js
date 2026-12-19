// src/services/fileTransferService.js
// Platforma duyarlı dosya dışa/içe aktarma adaptörü:
//  - Web / PWA        : Standart tarayıcı Blob indirmesi ve <input type="file">
//  - Windows (Tauri)  : Yerel kaydet/aç iletişim kutusu (@tauri-apps/plugin-dialog + plugin-fs)
//  - Android (Capacitor): Yerel önbellek dosyası + paylaşım sayfası (@capacitor/filesystem + share)
//
// Dinamik import() kullanılır: Web/PWA derlemesinde yerel eklentiler zorunlu değildir ve
// test ortamında adaptörler bağımlılık enjeksiyonu ile kolayca sahtelenebilir.

export const RUNTIME_PLATFORM = Object.freeze({
  WEB: 'web',
  DESKTOP: 'desktop',
  ANDROID: 'android',
})

export function getRuntimePlatform(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return RUNTIME_PLATFORM.WEB
  if (win.__TAURI_INTERNALS__ || win.__TAURI__) return RUNTIME_PLATFORM.DESKTOP
  if (typeof win.Capacitor?.isNativePlatform === 'function' && win.Capacitor.isNativePlatform()) {
    return RUNTIME_PLATFORM.ANDROID
  }
  return RUNTIME_PLATFORM.WEB
}

export function buildBackupFilename(filenamePrefix = 'progress-backup', now = new Date()) {
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19)
  return `${filenamePrefix}-${timestamp}.json`
}

function webBlobDownload(jsonString, filename) {
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function loadTauriAdapters() {
  const [dialog, fs] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ])
  return { save: dialog.save, open: dialog.open, writeTextFile: fs.writeTextFile, readTextFile: fs.readTextFile }
}

async function loadCapacitorAdapters() {
  const [fs, share] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ])
  return {
    Filesystem: fs.Filesystem,
    Directory: fs.Directory,
    Encoding: fs.Encoding,
    Share: share.Share,
  }
}

/**
 * Yedek JSON verisini çalışma ortamına uygun en güvenilir yolla dışa aktarır.
 */
export async function exportBackupFile(
  payload,
  { filenamePrefix = 'progress-backup', platform = getRuntimePlatform(), adapters = {} } = {}
) {
  const jsonString = JSON.stringify(payload, null, 2)
  const filename = buildBackupFilename(filenamePrefix)

  if (platform === RUNTIME_PLATFORM.DESKTOP) {
    const tauri = adapters.tauri ?? (await loadTauriAdapters())
    const targetPath = await tauri.save({
      defaultPath: filename,
      filters: [{ name: 'PROGRESS Yedek (JSON)', extensions: ['json'] }],
    })
    if (!targetPath) {
      return { platform, saved: false, cancelled: true, filename }
    }
    await tauri.writeTextFile(targetPath, jsonString)
    return { platform, saved: true, cancelled: false, path: targetPath, filename }
  }

  if (platform === RUNTIME_PLATFORM.ANDROID) {
    const cap = adapters.capacitor ?? (await loadCapacitorAdapters())
    const writeRes = await cap.Filesystem.writeFile({
      path: filename,
      data: jsonString,
      directory: cap.Directory.Cache,
      encoding: cap.Encoding.UTF8,
    })
    await cap.Share.share({
      title: 'PROGRESS Yedek Dosyası',
      text: 'PROGRESS yerel yedek dosyanızı güvenli bir konuma kaydedin.',
      url: writeRes.uri,
      dialogTitle: 'Yedeği Kaydet veya Paylaş',
    })
    return { platform, saved: true, cancelled: false, uri: writeRes.uri, filename }
  }

  const downloadFn = adapters.webDownload ?? webBlobDownload
  downloadFn(jsonString, filename)
  return { platform: RUNTIME_PLATFORM.WEB, saved: true, cancelled: false, filename }
}

/**
 * Masaüstü (Tauri) ortamında yerel dosya seçici ile JSON yedek metnini okur.
 * Web ve Android ortamında standart <input type="file"> kullanılması için { useFileInput: true } döner.
 */
export async function pickBackupFileNative({
  platform = getRuntimePlatform(),
  adapters = {},
} = {}) {
  if (platform !== RUNTIME_PLATFORM.DESKTOP) {
    return { useFileInput: true, cancelled: false }
  }

  const tauri = adapters.tauri ?? (await loadTauriAdapters())
  const selected = await tauri.open({
    multiple: false,
    filters: [{ name: 'PROGRESS Yedek (JSON)', extensions: ['json'] }],
  })
  if (!selected || Array.isArray(selected)) {
    return { useFileInput: false, cancelled: true }
  }

  const text = await tauri.readTextFile(selected)
  const fileName = String(selected).split(/[\\/]/).pop() || 'backup.json'
  const byteSize = new TextEncoder().encode(text).length
  return { useFileInput: false, cancelled: false, fileName, text, byteSize }
}
