// src/services/backupService.js
// Dexie ile yedek alma / geri yükleme işlemleri.
// Sadece doğrulanmış veri (validateBackupPayload çıktısı) veritabanına yazılır.

import { db } from '../db/database.js'
import { validateBackupPayload, summarizeDataset, isValidatedBackupData } from '../utils/backupValidator.js'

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
export async function exportBackupPayload() {
  return db.transaction('r', db.categories, db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const [categories, tasks, subtasks, progressLogs, activityLogs] = await Promise.all([
      db.categories.toArray(),
      db.tasks.toArray(),
      db.subtasks.toArray(),
      db.progressLogs.toArray(),
      db.activityLogs.toArray(),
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
export async function getCurrentDatabaseSummary() {
  return db.transaction('r', db.categories, db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const [categories, tasks, subtasks, progressLogs, activityLogs] = await Promise.all([
      db.categories.toArray(),
      db.tasks.toArray(),
      db.subtasks.toArray(),
      db.progressLogs.toArray(),
      db.activityLogs.toArray(),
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
export async function restoreBackupPayload(validatedData) {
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

  return db.transaction('rw', db.categories, db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    // 1. Mevcut verileri temizle
    await Promise.all([
      db.categories.clear(),
      db.tasks.clear(),
      db.subtasks.clear(),
      db.progressLogs.clear(),
      db.activityLogs.clear(),
    ])

    // 2. Doğrulanmış kayıtları ekle - SIRALI (FK bağımlılıkları için)
    // categories → tasks → subtasks → progressLogs → activityLogs
    // Beş tablo tek bir Dexie rw transaction içinde kalır. Rollback özelliği korunur.
    await db.categories.bulkAdd(validatedData.categories)
    await db.tasks.bulkAdd(validatedData.tasks)
    await db.subtasks.bulkAdd(validatedData.subtasks)
    await db.progressLogs.bulkAdd(validatedData.progressLogs)
    await db.activityLogs.bulkAdd(validatedData.activityLogs)
  })
}

