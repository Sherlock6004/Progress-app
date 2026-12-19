// src/services/backupService.js
// Dexie ile yedek alma / geri yükleme işlemleri (v2 / v3 / v4).
// Sadece doğrulanmış ve mühürlenmiş veri (validateBackupPayload çıktısı) veritabanına yazılır.

import { db } from '../db/database.js'
import {
  validateBackupPayload,
  summarizeDataset,
  isValidatedBackupData,
} from '../utils/backupValidator.js'
import { exportBackupFile, getRuntimePlatform } from './fileTransferService.js'

function resolveDb(targetDb) {
  return targetDb ?? db
}

/* ---------- Sabitler ---------- */

export const APP_VERSION = '2.0.0'
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024 // 10 MB
export const LAST_BACKUP_STORAGE_KEY = 'progress_last_backup_at'

const ALL_TABLE_NAMES = Object.freeze([
  'categories',
  'goals',
  'milestones',
  'projects',
  'tasks',
  'subtasks',
  'progressLogs',
  'activityLogs',
  'takingActions',
  'habits',
  'habitLogs',
  'dailyPlans',
  'notes',
])

function getAllTables(database) {
  return ALL_TABLE_NAMES.map((name) => database[name])
}

export function getLastBackupAt() {
  try {
    return localStorage.getItem(LAST_BACKUP_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setLastBackupAt(isoString) {
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, isoString)
  } catch {
    // Yoksay: localStorage erişilemeyebilir (gizli mod, kota dolu, vb.)
  }
}

/* ---------- Dışa Aktarma ---------- */

// Tüm 13 tabloyu tek bir salt-okunur transaction içinde okur, metadata + data zarfı döndürür.
export async function exportBackupPayload(targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('r', getAllTables(database), async () => {
    const [
      categories,
      goals,
      milestones,
      projects,
      tasks,
      subtasks,
      progressLogs,
      activityLogs,
      takingActions,
      habits,
      habitLogs,
      dailyPlans,
      notes,
    ] = await Promise.all(ALL_TABLE_NAMES.map((name) => database[name].toArray()))

    const meta = {
      app: 'PROGRESS',
      appVersion: APP_VERSION,
      backupFormatVersion: 1,
      dbSchemaVersion: 4,
      platform: getRuntimePlatform(),
      exportedAt: new Date().toISOString(),
      counts: {
        categories: categories.length,
        tasks: tasks.length,
        subtasks: subtasks.length,
        progressLogs: progressLogs.length,
        activityLogs: activityLogs.length,
        takingActions: takingActions.length,
        goals: goals.length,
        milestones: milestones.length,
        projects: projects.length,
        habits: habits.length,
        habitLogs: habitLogs.length,
        dailyPlans: dailyPlans.length,
        notes: notes.length,
      },
    }

    return {
      meta,
      data: {
        categories,
        tasks,
        subtasks,
        progressLogs,
        activityLogs,
        takingActions,
        goals,
        milestones,
        projects,
        habits,
        habitLogs,
        dailyPlans,
        notes,
      },
    }
  })
}

// Geriye dönük uyumluluk için korunur (web doğrudan indirme); yeni UI exportBackupFile kullanır.
export function downloadJsonFile(payload, filenamePrefix = 'progress-backup') {
  return exportBackupFile(payload, { filenamePrefix, platform: 'web' })
}

/* ---------- Mevcut Veritabanı Özeti ---------- */

export async function getCurrentDatabaseSummary(targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('r', getAllTables(database), async () => {
    const [
      categories,
      goals,
      milestones,
      projects,
      tasks,
      subtasks,
      progressLogs,
      activityLogs,
      takingActions,
      habits,
      habitLogs,
      dailyPlans,
      notes,
    ] = await Promise.all(ALL_TABLE_NAMES.map((name) => database[name].toArray()))

    return summarizeDataset({
      categories,
      tasks,
      subtasks,
      progressLogs,
      activityLogs,
      takingActions,
      goals,
      milestones,
      projects,
      habits,
      habitLogs,
      dailyPlans,
      notes,
    })
  })
}

/* ---------- Yedek Dosyası İnceleme ---------- */

export function inspectBackupText(text, fileName = 'backup.json', byteSize = null) {
  if (typeof fileName !== 'string' || !fileName.toLowerCase().endsWith('.json')) {
    throw new Error('Dosya .json uzantılı olmalı.')
  }
  const actualBytes =
    typeof byteSize === 'number' ? byteSize : new TextEncoder().encode(String(text ?? '')).length
  if (actualBytes > MAX_BACKUP_BYTES) {
    const sizeMb = (Math.ceil((actualBytes / (1024 * 1024)) * 100) / 100).toFixed(2)
    throw new Error(`Dosya boyutu 10 MB limitini aşıyor (seçilen dosya: ${sizeMb} MB).`)
  }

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

export async function inspectBackupFile(file) {
  if (!(file instanceof File)) {
    throw new Error('Geçersiz dosya nesnesi.')
  }
  if (!file.name.toLowerCase().endsWith('.json')) {
    throw new Error('Dosya .json uzantılı olmalı.')
  }
  if (file.size > MAX_BACKUP_BYTES) {
    const sizeMb = (Math.ceil((file.size / (1024 * 1024)) * 100) / 100).toFixed(2)
    throw new Error(`Dosya boyutu 10 MB limitini aşıyor (seçilen dosya: ${sizeMb} MB).`)
  }

  const text = await readFileAsText(file)
  return inspectBackupText(text, file.name, file.size)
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

// Sadece doğrulanmış ve mühürlenmiş veriyi kabul eder. Tüm 13 tabloyu tek bir rw transaction
// içinde değiştirir. Hata olursa Dexie tüm tabloları atomik olarak geri alır.
export async function restoreBackupPayload(validatedData, targetDb = null) {
  if (!isValidatedBackupData(validatedData)) {
    throw new Error(
      'Geçersiz veri: validateBackupPayload tarafından doğrulanıp mühürlenmiş veri bekleniyor. Ham veya değiştirilmiş veri reddedilir.'
    )
  }
  for (const name of ALL_TABLE_NAMES) {
    if (!Array.isArray(validatedData[name])) {
      throw new Error(`Geçersiz veri yapısı: ${name} tablosu dizi olmalı.`)
    }
  }

  const database = resolveDb(targetDb)
  return database.transaction('rw', getAllTables(database), async () => {
    // 1. Mevcut tüm tabloları temizle
    await Promise.all(ALL_TABLE_NAMES.map((name) => database[name].clear()))

    // 2. Doğrulanmış kayıtları FK bağımlılık sırasına göre ekle
    for (const name of ALL_TABLE_NAMES) {
      await database[name].bulkAdd(validatedData[name])
    }
  })
}
