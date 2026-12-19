// src/services/backupService.js
// Dexie ile yedek alma / geri yükleme işlemleri.
// Sadece doğrulanmış veri (validateBackupPayload çıktısı) veritabanına yazılır.

import { db } from '../db/database.js'
import { validateBackupPayload, summarizeDataset, isValidatedBackupData } from '../utils/backupValidator.js'

/**
 * Test amaçlı: varsayılan üretim DB'sini kullanır, test DB'si verilirse onu kullanır.
 * @param {Dexie} targetDb - Hedef veritabanı (varsayılan: üretim db)
 * @returns {Dexie}
 */
function resolveDb(targetDb) {
  return targetDb ?? db
}

/* ---------- Sabitler ---------- */

export const MAX_BACKUP_BYTES = 10 * 1024 * 1024 // 10 MB
export const LAST_BACKUP_STORAGE_KEY = 'progress_last_backup_at'

/**
 * localStorage'dan son yedek alma zamanını okur.
 * Erişim engellenirse (ör. gizli mod) hata fırlatmaz, null döner.
 * @returns {string|null} ISO 8601 tarih-saat stringi veya null
 */
export function getLastBackupAt() {
  try {
    return localStorage.getItem(LAST_BACKUP_STORAGE_KEY)
  } catch {
    return null
  }
}

/**
 * localStorage'a son yedek alma zamanını yazar.
 * Erişim engellenirse hata fırlatmaz.
 * @param {string} isoString - ISO 8601 tarih-saat (new Date().toISOString() formatında)
 *
 * AÇIK SORUMLULUK NOTU:
 * Bu fonksiyon, tarayıcıda **yedek indirme işleminin tetiklendiği zamanı** kaydeder.
 * Dosyanın kullanıcının diskine fiziksel olarak kaydedildiğini **garanti etmez**.
 * Kullanıcı indirmeyi iptal edebilir, tarayıcı indirmeyi engelleyebilir veya dosya farklı bir konuma kaydedilebilir.
 * Bu nedenle, bu zaman damgası "yedek başarıyla alındı" kanıtı değildir; sadece "indirme tetiklendi" bilgisidir.
 */
export function setLastBackupAt(isoString) {
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, isoString)
  } catch {
    // Yoksay: localStorage erişilemeyebilir (gizli mod, kota dolu, vb.)
  }
}

/* ---------- Dışa Aktarma ---------- */

// Beş tabloyu tek bir salt-okunur transaction içinde okur, metadata + data zarfı döndürür.
// targetDb: test için izole DB verilebilir (varsayılan: üretim db)
export async function exportBackupPayload(targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('r', database.categories, database.tasks, database.subtasks, database.progressLogs, database.activityLogs, async () => {
    const [categories, tasks, subtasks, progressLogs, activityLogs] = await Promise.all([
      database.categories.toArray(),
      database.tasks.toArray(),
      database.subtasks.toArray(),
      database.progressLogs.toArray(),
      database.activityLogs.toArray(),
    ])

    const meta = {
      app: 'PROGRESS',
      backupFormatVersion: 1,
      dbSchemaVersion: 2,
      exportedAt: new Date().toISOString(),
      counts: {
        categories: categories.length,
        tasks: tasks.length,
        subtasks: subtasks.length,
        progressLogs: progressLogs.length,
        activityLogs: activityLogs.length,
      },
    }

    return {
      meta,
      data: { categories, tasks, subtasks, progressLogs, activityLogs },
    }
  })
}

// JSON payload'ı Blob olarak indirir. Dosya adı: progress-backup-YYYY-MM-DDTHH-MM-SS.json
// BU İŞLEM: Tarayıcı indirme tetiklemesidir; dosyanın diske kesin kaydedildiğini garanti etmez.
export function downloadJsonFile(payload, filenamePrefix = 'progress-backup') {
  const jsonString = JSON.stringify(payload, null, 2)
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  const now = new Date()
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19) // YYYY-MM-DDTHH-MM-SS
  const filename = `${filenamePrefix}-${timestamp}.json`

  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)

  // Bellek sızıntısını önlemek için revoke et (indirme başladığında URL artık gerekmez)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* ---------- Mevcut Veritabanı Özeti ---------- */

// Canlı veritabanındaki verileri özetler (karşılaştırma ekranı için).
// targetDb: test için izole DB verilebilir (varsayılan: üretim db)
export async function getCurrentDatabaseSummary(targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('r', database.categories, database.tasks, database.subtasks, database.progressLogs, database.activityLogs, async () => {
    const [categories, tasks, subtasks, progressLogs, activityLogs] = await Promise.all([
      database.categories.toArray(),
      database.tasks.toArray(),
      database.subtasks.toArray(),
      database.progressLogs.toArray(),
      database.activityLogs.toArray(),
    ])

    return summarizeDataset({ categories, tasks, subtasks, progressLogs, activityLogs })
  })
}

/* ---------- Yedek Dosyası İnceleme ---------- */

// File nesnesini alır, doğrular, temizlenmiş veri + metadata + özet döndürür.
export async function inspectBackupFile(file) {
  if (!(file instanceof File)) {
    throw new Error('Geçersiz dosya nesnesi.')
  }
  if (!file.name.toLowerCase().endsWith('.json')) {
    throw new Error('Dosya .json uzantılı olmalı.')
  }
  if (file.size > MAX_BACKUP_BYTES) {
    throw new Error(`Dosya boyutu 10 MB limitini aşıyor (mevcut: ${Math.round(file.size / 1024)} KB).`)
  }

  const text = await readFileAsText(file)
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    throw new Error('JSON ayrıştırma hatası: ' + e.message, { cause: e })
  }

  const validation = validateBackupPayload(parsed)
  if (!validation.valid) {
    throw new Error('Yedek doğrulama başarısız: ' + validation.errors.join('; '))
  }

  const summary = summarizeDataset(validation.data)
  return {
    valid: true,
    validatedData: validation.data,
    meta: validation.meta,
    summary,
  }
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Dosya okunamadı.'))
    reader.readAsText(file)
  })
}

/* ---------- Geri Yükleme (Full Replacement) ---------- */

// Sadece doğrulanmış veriyi kabul eder. Beş tabloyu tek bir rw transaction içinde değiştirir.
// Strateji: Full Replacement — önce clear(), sonra bulkAdd(). Hata olursa rollback (Dexie otomatik).
// targetDb: test için izole DB verilebilir (varsayılan: üretim db)
export async function restoreBackupPayload(validatedData, targetDb = null) {
  // Doğrulama Mührü Kontrolü: validateBackupPayload tarafından mühürlenmiş veri olmalı
  if (!isValidatedBackupData(validatedData)) {
    throw new Error('Geçersiz veri: validateBackupPayload tarafından doğrulanıp mühürlenmiş veri bekleniyor. Ham veya değiştirilmiş veri reddedilir.')
  }
  if (!Array.isArray(validatedData.categories) ||
      !Array.isArray(validatedData.tasks) ||
      !Array.isArray(validatedData.subtasks) ||
      !Array.isArray(validatedData.progressLogs) ||
      !Array.isArray(validatedData.activityLogs)) {
    throw new Error('Geçersiz veri yapısı: beş tablo dizi olmalı.')
  }

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.categories, database.tasks, database.subtasks, database.progressLogs, database.activityLogs, async () => {
    // 1. Mevcut verileri temizle
    await Promise.all([
      database.categories.clear(),
      database.tasks.clear(),
      database.subtasks.clear(),
      database.progressLogs.clear(),
      database.activityLogs.clear(),
    ])

    // 2. Doğrulanmış kayıtları ekle - SIRALI (FK bağımlılıkları için)
    // categories → tasks → subtasks → progressLogs → activityLogs
    // Beş tablo tek bir Dexie rw transaction içinde kalır. Rollback özelliği korunur.
    await database.categories.bulkAdd(validatedData.categories)
    await database.tasks.bulkAdd(validatedData.tasks)
    await database.subtasks.bulkAdd(validatedData.subtasks)
    await database.progressLogs.bulkAdd(validatedData.progressLogs)
    await database.activityLogs.bulkAdd(validatedData.activityLogs)
  })
}

