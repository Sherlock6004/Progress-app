// src/utils/backupValidator.js
// Bağımsız yedek doğrulama motoru. Dexie/IndexedDB erişimi YOK.
// Prototype pollution önleme için allowlist tabanlı temizleme yapar.

import { SYSTEM_CATEGORY_KEYS } from '../db/database.js'

/* ---------- Sabitler ---------- */

const BACKUP_FORMAT_VERSION = 1
const DB_SCHEMA_VERSION = 2
const APP_NAME = 'PROGRESS'

const MAX_ACTIVE_TASKS = 3
const TITLE_MAX = 120
const CATEGORY_NAME_MAX = 40
const MIN_WEIGHT = 0.1
const MAX_WEIGHT = 1000

const VALID_TYPES = Object.freeze(['standard', 'course'])
const VALID_STATUSES = Object.freeze(['active', 'backlog', 'archived'])
const VALID_SYSTEM_KEYS = Object.freeze(Object.values(SYSTEM_CATEGORY_KEYS))

const REQUIRED_TABLES = Object.freeze(['categories', 'tasks', 'subtasks', 'progressLogs', 'activityLogs'])

/* ---------- Allowlist'ler (Prototype Pollution Önleme) ---------- */

const ALLOWLIST = Object.freeze({
  categories: ['id', 'name', 'color', 'isSystem', 'systemKey', 'updatedAt', 'revision', 'isDeleted'],
  tasks: ['id', 'categoryId', 'title', 'type', 'status', 'progress', 'useCustomWeights', 'createdAt', 'updatedAt', 'revision', 'completedAt', 'isDeleted'],
  subtasks: ['id', 'taskId', 'title', 'progress', 'weight', 'order', 'updatedAt', 'revision', 'isDeleted'],
  progressLogs: ['id', 'taskId', 'categoryId', 'previousProgress', 'newProgress', 'recordedAt'],
  activityLogs: ['date', 'actionCount', 'updatedAt'],
})

/* ---------- Doğrulama Mührü (WeakSet + Derin Dondurma) ---------- */

const VALIDATED_SEAL = new WeakSet()

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj
  if (Object.isFrozen(obj)) return obj

  if (Array.isArray(obj)) {
    for (const item of obj) {
      deepFreeze(item)
    }
  } else {
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key])
    }
  }
  return Object.freeze(obj)
}

/* ---------- Yardımcı Fonksiyonlar ---------- */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}

function cleanObject(source, allowedKeys) {
  if (!isPlainObject(source)) return null
  const target = Object.create(null)
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      target[key] = source[key]
    }
  }
  return target
}

function isValidUUID(value) {
  if (typeof value !== 'string') return false
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  return uuidRegex.test(value)
}

/**
 * Sıkı ISO 8601 tarih-saat doğrulaması.
 * Format: YYYY-MM-DDTHH:mm:ss.sssZ veya YYYY-MM-DDTHH:mm:ss.sss±HH:mm
 * - Regex ile format kontrolü
 * - Date.UTC ile gerçek takvim günü doğrulaması (30 Şubat, 31 Nisan reddedilir)
 * - Saat 00-23, dakika 00-59, saniye 00-59
 * - Timezone offset: Z veya ±HH:mm (saat 00-23, dakika 00-59)
 */
function isValidIsoDateTime(value) {
  if (typeof value !== 'string') return false

  const isoRegex = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|([+-])(\d{2}):(\d{2}))$/
  const match = value.match(isoRegex)
  if (!match) return false

  const [, yearStr, monthStr, dayStr, hourStr, minuteStr, secondStr, tzSign, tzHourStr, tzMinuteStr] = match
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)
  const hour = Number(hourStr)
  const minute = Number(minuteStr)
  const second = Number(secondStr)

  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false
  if (hour < 0 || hour > 23) return false
  if (minute < 0 || minute > 59) return false
  if (second < 0 || second > 59) return false

  const utcDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (utcDate.getUTCFullYear() !== year) return false
  if (utcDate.getUTCMonth() !== month - 1) return false
  if (utcDate.getUTCDate() !== day) return false
  if (utcDate.getUTCHours() !== hour) return false
  if (utcDate.getUTCMinutes() !== minute) return false
  if (utcDate.getUTCSeconds() !== second) return false

  if (tzSign) {
    const tzHour = Number(tzHourStr)
    const tzMinute = Number(tzMinuteStr)
    if (tzHour < 0 || tzHour > 23) return false
    if (tzMinute < 0 || tzMinute > 59) return false
  }

  if (!Number.isFinite(Date.parse(value))) return false

  return true
}

/**
 * Takvim günü anahtarı doğrulaması (activityLogs.date için).
 * Format: YYYY-MM-DD (kesin)
 * Gerçek takvim tarihi olmalı (30 Şubat, 31 Nisan, 13. ay reddedilir)
 */
function isValidCalendarDateKey(value) {
  if (typeof value !== 'string') return false
  const localDateRegex = /^\d{4}-\d{2}-\d{2}$/
  if (!localDateRegex.test(value)) return false

  const [yearStr, monthStr, dayStr] = value.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)

  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false

  const utcDate = new Date(Date.UTC(year, month - 1, day))
  return utcDate.getUTCFullYear() === year &&
         utcDate.getUTCMonth() === month - 1 &&
         utcDate.getUTCDate() === day
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value >= 1
}

function isBoolean(value) {
  return typeof value === 'boolean'
}

/**
 * Sıkı progress doğrulaması: yalnızca gerçek number türü, sonlu, 0-100 aralığı.
 * null, string, NaN, Infinity reddedilir. Sessiz normalize YAPILMAZ.
 */
function isValidProgressValue(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}

/* ---------- Ana Doğrulama Fonksiyonu ---------- */

export function validateBackupPayload(rawInput) {
  const errors = []

  // 1. JSON parse
  let payload
  if (typeof rawInput === 'string') {
    try {
      payload = JSON.parse(rawInput)
    } catch (e) {
      return { valid: false, errors: ['JSON sözdizimi hatası: ' + e.message] }
    }
  } else if (isPlainObject(rawInput)) {
    payload = rawInput
  } else {
    return { valid: false, errors: ['Girdi string veya plain object olmalı.'] }
  }

  // 2. Kök yapı: meta + data
  if (!isPlainObject(payload)) {
    return { valid: false, errors: ['Yedek kök nesne olmalı.'] }
  }
  if (!isPlainObject(payload.meta)) {
    errors.push('Eksik veya geçersiz "meta" alanı.')
  }
  if (!isPlainObject(payload.data)) {
    errors.push('Eksik veya geçersiz "data" alanı.')
  }
  if (errors.length > 0) {
    return { valid: false, errors }
  }

  const { meta, data } = payload

  // 3. Meta alanları
  if (meta.app !== APP_NAME) {
    errors.push(`Uygulama adı eşleşmiyor: bekleyen "${APP_NAME}", gelen "${meta.app}"`)
  }
  if (meta.backupFormatVersion !== BACKUP_FORMAT_VERSION) {
    errors.push(`Yedek format sürümü uyumsuz: bekleyen ${BACKUP_FORMAT_VERSION}, gelen ${meta.backupFormatVersion}`)
  }
  if (meta.dbSchemaVersion !== DB_SCHEMA_VERSION) {
    errors.push(`Veritabanı şema sürümü uyumsuz: bekleyen ${DB_SCHEMA_VERSION}, gelen ${meta.dbSchemaVersion}`)
  }
  if (typeof meta.exportedAt !== 'string' || !isValidIsoDateTime(meta.exportedAt)) {
    errors.push('meta.exportedAt geçerli bir ISO 8601 tarih-saat olmalı.')
  }
  if (!isPlainObject(meta.counts)) {
    errors.push('meta.counts nesne olmalı.')
  }

  // 4. Beş tablonun varlığı
  for (const table of REQUIRED_TABLES) {
    if (!Array.isArray(data[table])) {
      errors.push(`Eksik tablo: ${table} (dizi olmalı)`)
    }
  }
  // EKSİK TABLO KONTROLÜ: Herhangi bir tablo eksik veya dizi değilse hemen sonlan.
  // Sonraki aşamalarda data.categories.length gibi ifadelerle TypeError oluşmasın.
  if (errors.length > 0) {
    return { valid: false, errors }
  }
  /* ---------- 5. Allowlist ile temizleme ve alan doğrulama ---------- */

  // BOŞ TABLOLAR: Beş tabloyu baştan boş dizi olarak başlat.
  // Herhangi bir tablo boş olsa bile doğrulama ve geri yükleme başarılı olmalı.
  const cleaned = {
    categories: [],
    tasks: [],
    subtasks: [],
    progressLogs: [],
    activityLogs: [],
  }
  const idSets = {
    categories: new Set(),
    tasks: new Set(),
    subtasks: new Set(),
    progressLogs: new Set(),
    activityLogs: new Set(),
  }

  // Categories
  for (let i = 0; i < data.categories.length; i++) {
    const item = data.categories[i]
    const cleanedItem = cleanObject(item, ALLOWLIST.categories)
    if (!cleanedItem) { errors.push(`categories[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`categories[${i}].id: geçersiz UUID`); continue }
    if (idSets.categories.has(cleanedItem.id)) { errors.push(`categories[${i}].id: yinelenen UUID`); continue }
    idSets.categories.add(cleanedItem.id)

    if (typeof cleanedItem.name !== 'string' || cleanedItem.name.trim() === '') {
      errors.push(`categories[${i}].name: boş olamaz`)
    } else if (cleanedItem.name.length > CATEGORY_NAME_MAX) {
      errors.push(`categories[${i}].name: en fazla ${CATEGORY_NAME_MAX} karakter`)
    }
    if (typeof cleanedItem.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(cleanedItem.color)) {
      errors.push(`categories[${i}].color: geçersiz hex renk`)
    }
    if (!isBoolean(cleanedItem.isSystem)) {
      errors.push(`categories[${i}].isSystem: boolean olmalı`)
    }
    if (cleanedItem.isSystem) {
      if (typeof cleanedItem.systemKey !== 'string' || !VALID_SYSTEM_KEYS.includes(cleanedItem.systemKey)) {
        errors.push(`categories[${i}].systemKey: geçersiz sistem anahtarı`)
      }
    } else {
      if (cleanedItem.systemKey !== undefined && cleanedItem.systemKey !== null) {
        errors.push(`categories[${i}].systemKey: özel kategoride null/undefined olmalı`)
      }
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`categories[${i}].updatedAt: geçersiz ISO 8601 tarih-saat`)
    }
    if (!isPositiveInteger(cleanedItem.revision)) {
      errors.push(`categories[${i}].revision: 1 veya daha büyük tam sayı olmalı`)
    }
    if (!isBoolean(cleanedItem.isDeleted)) {
      errors.push(`categories[${i}].isDeleted: boolean olmalı`)
    }

    cleaned.categories.push(cleanedItem)
  }
  if (errors.length > 0) {
    return { valid: false, errors }
  }
  // Tasks
  for (let i = 0; i < data.tasks.length; i++) {
    const item = data.tasks[i]
    const cleanedItem = cleanObject(item, ALLOWLIST.tasks)
    if (!cleanedItem) { errors.push(`tasks[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`tasks[${i}].id: geçersiz UUID`); continue }
    if (idSets.tasks.has(cleanedItem.id)) { errors.push(`tasks[${i}].id: yinelenen UUID`); continue }
    idSets.tasks.add(cleanedItem.id)

    if (!idSets.categories.has(cleanedItem.categoryId)) {
      errors.push(`tasks[${i}].categoryId: categories tablosunda yok`)
    }
    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`tasks[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`tasks[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (!VALID_TYPES.includes(cleanedItem.type)) {
      errors.push(`tasks[${i}].type: geçersiz (standard/course)`)
    }
    if (!VALID_STATUSES.includes(cleanedItem.status)) {
      errors.push(`tasks[${i}].status: geçersiz (active/backlog/archived)`)
    }
    if (!isValidProgressValue(cleanedItem.progress)) {
      errors.push(`tasks[${i}].progress: 0-100 arası sonlu sayı (number türü) olmalı`)
    }
    if (!isBoolean(cleanedItem.useCustomWeights)) {
      errors.push(`tasks[${i}].useCustomWeights: boolean olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`tasks[${i}].createdAt: geçersiz ISO 8601 tarih-saat`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`tasks[${i}].updatedAt: geçersiz ISO 8601 tarih-saat`)
    }
    if (!isPositiveInteger(cleanedItem.revision)) {
      errors.push(`tasks[${i}].revision: 1 veya daha büyük tam sayı olmalı`)
    }
    if (cleanedItem.completedAt !== null && !isValidIsoDateTime(cleanedItem.completedAt)) {
      errors.push(`tasks[${i}].completedAt: null veya geçerli ISO 8601 tarih-saat olmalı`)
    }
    if (!isBoolean(cleanedItem.isDeleted)) {
      errors.push(`tasks[${i}].isDeleted: boolean olmalı`)
    }

    cleaned.tasks.push(cleanedItem)
  }
  // Subtasks
  for (let i = 0; i < data.subtasks.length; i++) {
    const item = data.subtasks[i]
    const cleanedItem = cleanObject(item, ALLOWLIST.subtasks)
    if (!cleanedItem) { errors.push(`subtasks[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`subtasks[${i}].id: geçersiz UUID`); continue }
    if (idSets.subtasks.has(cleanedItem.id)) { errors.push(`subtasks[${i}].id: yinelenen UUID`); continue }
    idSets.subtasks.add(cleanedItem.id)

    if (!idSets.tasks.has(cleanedItem.taskId)) {
      errors.push(`subtasks[${i}].taskId: tasks tablosunda yok`)
    }
    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`subtasks[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`subtasks[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (!isValidProgressValue(cleanedItem.progress)) {
      errors.push(`subtasks[${i}].progress: 0-100 arası sonlu sayı (number türü) olmalı`)
    }
    // WEIGHT TİP KONTROLÜ: Veritabanı number türü bekliyor.
    // Number() dönüşümü yapmadan sadece number türünü kabul et (string, boolean reddedilir).
    // Temizlenen kayıtta veri türü korunur.
    if (typeof cleanedItem.weight !== 'number' || !Number.isFinite(cleanedItem.weight) || cleanedItem.weight < MIN_WEIGHT || cleanedItem.weight > MAX_WEIGHT) {
      errors.push(`subtasks[${i}].weight: ${MIN_WEIGHT}-${MAX_WEIGHT} arası sonlu number türünde değer olmalı`)
    }
    if (!isNonNegativeInteger(cleanedItem.order)) {
      errors.push(`subtasks[${i}].order: negatif olmayan tam sayı olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`subtasks[${i}].updatedAt: geçersiz ISO 8601 tarih-saat`)
    }
    if (!isPositiveInteger(cleanedItem.revision)) {
      errors.push(`subtasks[${i}].revision: 1 veya daha büyük tam sayı olmalı`)
    }
    if (!isBoolean(cleanedItem.isDeleted)) {
      errors.push(`subtasks[${i}].isDeleted: boolean olmalı`)
    }

    cleaned.subtasks.push(cleanedItem)
  }

  // ProgressLogs
  for (let i = 0; i < data.progressLogs.length; i++) {
    const item = data.progressLogs[i]
    const cleanedItem = cleanObject(item, ALLOWLIST.progressLogs)
    if (!cleanedItem) { errors.push(`progressLogs[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`progressLogs[${i}].id: geçersiz UUID`); continue }
    if (idSets.progressLogs.has(cleanedItem.id)) { errors.push(`progressLogs[${i}].id: yinelenen UUID`); continue }
    idSets.progressLogs.add(cleanedItem.id)

    if (!idSets.tasks.has(cleanedItem.taskId)) {
      errors.push(`progressLogs[${i}].taskId: tasks tablosunda yok`)
    }
    if (!idSets.categories.has(cleanedItem.categoryId)) {
      errors.push(`progressLogs[${i}].categoryId: categories tablosunda yok`)
    }
    if (!isValidProgressValue(cleanedItem.previousProgress)) {
      errors.push(`progressLogs[${i}].previousProgress: 0-100 arası sonlu sayı (number türü) olmalı`)
    }
    if (!isValidProgressValue(cleanedItem.newProgress)) {
      errors.push(`progressLogs[${i}].newProgress: 0-100 arası sonlu sayı (number türü) olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.recordedAt)) {
      errors.push(`progressLogs[${i}].recordedAt: geçersiz ISO 8601 tarih-saat`)
    }

    cleaned.progressLogs.push(cleanedItem)
  }
  // ActivityLogs
  const seenDates = new Set()
  for (let i = 0; i < data.activityLogs.length; i++) {
    const item = data.activityLogs[i]
    const cleanedItem = cleanObject(item, ALLOWLIST.activityLogs)
    if (!cleanedItem) { errors.push(`activityLogs[${i}]: geçersiz nesne`); continue }

    if (!isValidCalendarDateKey(cleanedItem.date)) {
      errors.push(`activityLogs[${i}].date: geçersiz YYYY-MM-DD formatı veya gerçek takvim tarihi değil`)
    } else if (seenDates.has(cleanedItem.date)) {
      errors.push(`activityLogs[${i}].date: yinelenen tarih (primary key)`)
    } else {
      seenDates.add(cleanedItem.date)
    }
    if (!isNonNegativeInteger(cleanedItem.actionCount)) {
      errors.push(`activityLogs[${i}].actionCount: negatif olmayan tam sayı olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`activityLogs[${i}].updatedAt: geçersiz ISO 8601 tarih-saat`)
    }

    cleaned.activityLogs.push(cleanedItem)
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  /* ---------- 6. İlişkisel Bütünlük (yukarıda kısmen yapıldı, tam kontroller) ---------- */

  // Categories: sistem kategorileri unique kontrolü
  const systemKeyCounts = {}
  for (const cat of cleaned.categories) {
    if (cat.isSystem && cat.systemKey) {
      systemKeyCounts[cat.systemKey] = (systemKeyCounts[cat.systemKey] || 0) + 1
    }
  }
  for (const [key, count] of Object.entries(systemKeyCounts)) {
    if (count > 1) {
      errors.push(`Sistem kategorisi anahtarı yineleniyor: ${key} (${count} adet)`)
    }
  }

  // University kategorisi: tam 1 adet aktif (isDeleted=false)
  const universityCats = cleaned.categories.filter(c => c.isSystem && c.systemKey === SYSTEM_CATEGORY_KEYS.UNIVERSITY && !c.isDeleted)
  if (universityCats.length !== 1) {
    errors.push(`Üniversite sistem kategorisi tam 1 adet aktif olmalı (mevcut: ${universityCats.length})`)
  }

  // Subtask order unique per taskId
  const orderMap = new Map()
  for (const st of cleaned.subtasks) {
    if (st.isDeleted) continue
    const key = st.taskId + '|' + st.order
    if (orderMap.has(key)) {
      errors.push(`subtasks: aynı taskId (${st.taskId}) için yinelenen order: ${st.order}`)
    }
    orderMap.set(key, true)
  }

  /* ---------- 7. Domain Kuralları ---------- */

  // Aktif görev sayısı ≤ 3 (soft-delete olmayan, status=active)
  const activeTaskCount = cleaned.tasks.filter(t => t.status === 'active' && !t.isDeleted).length
  if (activeTaskCount > MAX_ACTIVE_TASKS) {
    errors.push(`Aktif görev sayısı ${MAX_ACTIVE_TASKS}'ü geçemez (mevcut: ${activeTaskCount})`)
  }

  // Course görevleri university kategorisine bağlı olmalı
  const universityCatId = universityCats[0]?.id
  for (const task of cleaned.tasks) {
    if (task.type === 'course' && task.categoryId !== universityCatId) {
      errors.push(`Ders görevi (${task.id}) Üniversite kategorisine bağlı değil`)
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  // Başarılı: Derin dondurma ve mühürleme
  const frozenData = deepFreeze(cleaned)
  VALIDATED_SEAL.add(frozenData)

  return {
    valid: true,
    data: frozenData,
    meta: {
      app: meta.app,
      backupFormatVersion: meta.backupFormatVersion,
      dbSchemaVersion: meta.dbSchemaVersion,
      exportedAt: meta.exportedAt,
      counts: meta.counts,
    }
  }
}

/**
 * Verilen nesnenin validateBackupPayload tarafından doğrulanıp,
 * derin dondurulup mühürlenmiş bir veri olup olmadığını kontrol eder.
 */
export function isValidatedBackupData(candidate) {
  return Boolean(
    candidate &&
    typeof candidate === 'object' &&
    Object.isFrozen(candidate) &&
    VALIDATED_SEAL.has(candidate)
  )
}

/* ---------- Veri Özeti (Karşılaştırma Ekranı İçin) ---------- */

export function summarizeDataset(data) {
  if (!isPlainObject(data)) {
    return {
      categories: 0,
      tasksTotal: 0,
      tasksActive: 0,
      tasksBacklog: 0,
      tasksArchived: 0,
      subtasks: 0,
      progressLogs: 0,
      activityLogs: 0,
      softDeletedCount: { categories: 0, tasks: 0, subtasks: 0, total: 0 }
    }
  }

  const cats = Array.isArray(data.categories) ? data.categories : []
  const tasks = Array.isArray(data.tasks) ? data.tasks : []
  const subtasks = Array.isArray(data.subtasks) ? data.subtasks : []
  const progressLogs = Array.isArray(data.progressLogs) ? data.progressLogs : []
  const activityLogs = Array.isArray(data.activityLogs) ? data.activityLogs : []

  // SUMMARIZE DATASET: categories, tasksTotal, subtasks -> sadece !isDeleted kayıtları say
  const activeCategories = cats.filter(c => !c.isDeleted)
  const activeTasks = tasks.filter(t => !t.isDeleted)
  const activeSubtasks = subtasks.filter(s => !s.isDeleted)

  const softDeletedCategories = cats.filter(c => c.isDeleted).length
  const softDeletedTasks = tasks.filter(t => t.isDeleted).length
  const softDeletedSubtasks = subtasks.filter(s => s.isDeleted).length

  return {
    categories: activeCategories.length,
    tasksTotal: activeTasks.length,
    tasksActive: activeTasks.filter(t => t.status === 'active').length,
    tasksBacklog: activeTasks.filter(t => t.status === 'backlog').length,
    tasksArchived: activeTasks.filter(t => t.status === 'archived').length,
    subtasks: activeSubtasks.length,
    progressLogs: progressLogs.length,
    activityLogs: activityLogs.length,
    softDeletedCount: {
      categories: softDeletedCategories,
      tasks: softDeletedTasks,
      subtasks: softDeletedSubtasks,
      total: softDeletedCategories + softDeletedTasks + softDeletedSubtasks
    }
  }
}