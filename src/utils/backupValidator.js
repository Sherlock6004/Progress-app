// src/utils/backupValidator.js
// Bağımsız yedek doğrulama motoru (v2 / v3 / v4). Dexie/IndexedDB erişimi YOK.
// Prototype pollution önleme için allowlist tabanlı temizleme, derin dondurma ve WeakSet mührü uygular.

import { SYSTEM_CATEGORY_KEYS } from '../db/database.js'
import { isValidCalendarDateKey } from './dateUtils.js'

/* ---------- Sabitler ---------- */

const BACKUP_FORMAT_VERSION = 1
const CURRENT_DB_SCHEMA_VERSION = 4
const SUPPORTED_DB_SCHEMA_VERSIONS = Object.freeze([2, 3, 4])
const APP_NAME = 'PROGRESS'

const MAX_ACTIVE_TASKS = 3
const TITLE_MAX = 120
const NOTE_MAX = 1000
const GOAL_DESC_MAX = 2000
const HABIT_DESC_MAX = 600
const HABIT_LOG_NOTE_MAX = 300
const DAILY_NOTE_MAX = 4000
const PRIORITY_TEXT_MAX = 160
const NOTE_CONTENT_MAX = 20000
const CATEGORY_NAME_MAX = 40
const TAG_MAX = 30
const MIN_WEIGHT = 0.1
const MAX_WEIGHT = 1000

const VALID_TYPES = Object.freeze(['standard', 'course'])
const VALID_STATUSES = Object.freeze(['active', 'backlog', 'archived'])
const VALID_SYSTEM_KEYS = Object.freeze(Object.values(SYSTEM_CATEGORY_KEYS))
const VALID_GOAL_HORIZONS = Object.freeze(['short', 'medium', 'long'])
const VALID_GOAL_STATUSES = Object.freeze(['active', 'paused', 'completed', 'archived'])
const VALID_MILESTONE_STATUSES = Object.freeze(['pending', 'in_progress', 'completed'])
const VALID_PROJECT_STATUSES = Object.freeze(['active', 'paused', 'completed', 'archived'])
const VALID_HABIT_FREQUENCIES = Object.freeze(['daily', 'weekly', 'custom'])
const VALID_HABIT_LOG_STATUSES = Object.freeze(['completed', 'skipped'])
const VALID_PLATFORMS = Object.freeze(['web', 'desktop', 'android'])

const REQUIRED_V2_TABLES = Object.freeze([
  'categories',
  'tasks',
  'subtasks',
  'progressLogs',
  'activityLogs',
])
const V4_TABLES = Object.freeze([
  'goals',
  'milestones',
  'projects',
  'habits',
  'habitLogs',
  'dailyPlans',
  'notes',
])

/* ---------- Allowlist'ler (Prototype Pollution Önleme) ---------- */

const ALLOWLIST = Object.freeze({
  categories: ['id', 'name', 'color', 'isSystem', 'systemKey', 'updatedAt', 'revision', 'isDeleted'],
  tasks: [
    'id',
    'categoryId',
    'goalId',
    'projectId',
    'title',
    'type',
    'status',
    'progress',
    'useCustomWeights',
    'createdAt',
    'updatedAt',
    'revision',
    'completedAt',
    'isDeleted',
  ],
  subtasks: ['id', 'taskId', 'title', 'progress', 'weight', 'order', 'updatedAt', 'revision', 'isDeleted'],
  progressLogs: ['id', 'taskId', 'categoryId', 'previousProgress', 'newProgress', 'recordedAt'],
  activityLogs: ['date', 'actionCount', 'updatedAt'],
  takingActions: [
    'id',
    'title',
    'actionDate',
    'note',
    'categoryId',
    'goalId',
    'createdAt',
    'updatedAt',
    'revision',
    'isDeleted',
  ],
  goals: [
    'id',
    'title',
    'description',
    'horizon',
    'category',
    'status',
    'startDate',
    'targetDate',
    'parentGoalId',
    'completedAt',
    'createdAt',
    'updatedAt',
  ],
  milestones: [
    'id',
    'goalId',
    'title',
    'description',
    'targetDate',
    'status',
    'order',
    'completedAt',
    'createdAt',
    'updatedAt',
  ],
  projects: [
    'id',
    'title',
    'description',
    'status',
    'goalId',
    'milestoneId',
    'targetDate',
    'createdAt',
    'updatedAt',
  ],
  habits: [
    'id',
    'title',
    'description',
    'category',
    'frequencyType',
    'targetDaysOfWeek',
    'targetPerWeek',
    'goalId',
    'archived',
    'createdAt',
    'updatedAt',
  ],
  habitLogs: ['id', 'habitId', 'date', 'status', 'note', 'createdAt'],
  dailyPlans: ['date', 'priorities', 'focusNote', 'dailyNote', 'reflection', 'createdAt', 'updatedAt'],
  dailyPlanPriority: ['id', 'text', 'taskId', 'completed'],
  notes: [
    'id',
    'title',
    'content',
    'category',
    'tags',
    'pinned',
    'archived',
    'linkedGoalId',
    'linkedProjectId',
    'linkedTaskId',
    'dailyDate',
    'createdAt',
    'updatedAt',
  ],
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

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value >= 1
}

function isBoolean(value) {
  return typeof value === 'boolean'
}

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
  if (!SUPPORTED_DB_SCHEMA_VERSIONS.includes(meta.dbSchemaVersion)) {
    errors.push(
      `Veritabanı şema sürümü uyumsuz: bekleyen ${SUPPORTED_DB_SCHEMA_VERSIONS.join(', ')}, gelen ${meta.dbSchemaVersion}`
    )
  }
  if (typeof meta.exportedAt !== 'string' || !isValidIsoDateTime(meta.exportedAt)) {
    errors.push('meta.exportedAt geçerli bir ISO 8601 tarih-saat olmalı.')
  }
  if (!isPlainObject(meta.counts)) {
    errors.push('meta.counts nesne olmalı.')
  }
  if (meta.appVersion !== undefined && (typeof meta.appVersion !== 'string' || meta.appVersion.length > 32)) {
    errors.push('meta.appVersion geçersiz.')
  }
  if (meta.platform !== undefined && !VALID_PLATFORMS.includes(meta.platform)) {
    errors.push('meta.platform geçersiz (web/desktop/android).')
  }

  // 4. Tabloların varlığı (v2 / v3 / v4 uyumlu)
  for (const table of REQUIRED_V2_TABLES) {
    if (!Array.isArray(data[table])) {
      errors.push(`Eksik tablo: ${table} (dizi olmalı)`)
    }
  }
  if (meta.dbSchemaVersion >= 3) {
    if (!Array.isArray(data.takingActions)) {
      errors.push('Eksik tablo: takingActions (dizi olmalı)')
    }
  } else if (data.takingActions !== undefined && !Array.isArray(data.takingActions)) {
    errors.push('Geçersiz tablo: takingActions (dizi olmalı)')
  }

  for (const table of V4_TABLES) {
    if (meta.dbSchemaVersion === CURRENT_DB_SCHEMA_VERSION) {
      if (!Array.isArray(data[table])) {
        errors.push(`Eksik tablo: ${table} (dizi olmalı)`)
      }
    } else if (data[table] !== undefined && !Array.isArray(data[table])) {
      errors.push(`Geçersiz tablo: ${table} (dizi olmalı)`)
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  /* ---------- 5. Allowlist ile temizleme ve alan doğrulama ---------- */

  const cleaned = {
    categories: [],
    tasks: [],
    subtasks: [],
    progressLogs: [],
    activityLogs: [],
    takingActions: [],
    goals: [],
    milestones: [],
    projects: [],
    habits: [],
    habitLogs: [],
    dailyPlans: [],
    notes: [],
  }
  const idSets = {
    categories: new Set(),
    tasks: new Set(),
    subtasks: new Set(),
    progressLogs: new Set(),
    activityLogs: new Set(),
    takingActions: new Set(),
    goals: new Set(),
    milestones: new Set(),
    projects: new Set(),
    habits: new Set(),
    habitLogs: new Set(),
    notes: new Set(),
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

  // Goals (tasks/projects/habits/notes/takingActions tarafından referans verilebileceği için önce doğrulanır)
  const rawGoals = Array.isArray(data.goals) ? data.goals : []
  for (let i = 0; i < rawGoals.length; i++) {
    const cleanedItem = cleanObject(rawGoals[i], ALLOWLIST.goals)
    if (!cleanedItem) { errors.push(`goals[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`goals[${i}].id: geçersiz UUID`); continue }
    if (idSets.goals.has(cleanedItem.id)) { errors.push(`goals[${i}].id: yinelenen UUID`); continue }
    idSets.goals.add(cleanedItem.id)

    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`goals[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`goals[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (typeof cleanedItem.description !== 'string' || cleanedItem.description.length > GOAL_DESC_MAX) {
      errors.push(`goals[${i}].description: metin (en fazla ${GOAL_DESC_MAX} karakter) olmalı`)
    }
    if (!VALID_GOAL_HORIZONS.includes(cleanedItem.horizon)) {
      errors.push(`goals[${i}].horizon: geçersiz (short/medium/long)`)
    }
    if (typeof cleanedItem.category !== 'string' || cleanedItem.category.length > CATEGORY_NAME_MAX) {
      errors.push(`goals[${i}].category: metin (en fazla ${CATEGORY_NAME_MAX} karakter) olmalı`)
    }
    if (!VALID_GOAL_STATUSES.includes(cleanedItem.status)) {
      errors.push(`goals[${i}].status: geçersiz`)
    }
    if (cleanedItem.startDate !== null && !isValidCalendarDateKey(cleanedItem.startDate)) {
      errors.push(`goals[${i}].startDate: null veya YYYY-MM-DD olmalı`)
    }
    if (cleanedItem.targetDate !== null && !isValidCalendarDateKey(cleanedItem.targetDate)) {
      errors.push(`goals[${i}].targetDate: null veya YYYY-MM-DD olmalı`)
    }
    if (cleanedItem.parentGoalId !== null && !isValidUUID(cleanedItem.parentGoalId)) {
      errors.push(`goals[${i}].parentGoalId: null veya geçerli UUID olmalı`)
    }
    if (cleanedItem.parentGoalId === cleanedItem.id) {
      errors.push(`goals[${i}].parentGoalId: kendi kendine referans veremez`)
    }
    if (cleanedItem.completedAt !== null && !isValidIsoDateTime(cleanedItem.completedAt)) {
      errors.push(`goals[${i}].completedAt: null veya geçerli ISO 8601 olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`goals[${i}].createdAt: geçersiz ISO 8601`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`goals[${i}].updatedAt: geçersiz ISO 8601`)
    }

    cleaned.goals.push(cleanedItem)
  }
  for (let i = 0; i < cleaned.goals.length; i++) {
    const g = cleaned.goals[i]
    if (g.parentGoalId !== null && !idSets.goals.has(g.parentGoalId)) {
      errors.push(`goals[${i}].parentGoalId: goals tablosunda yok`)
    }
  }

  // Milestones
  const rawMilestones = Array.isArray(data.milestones) ? data.milestones : []
  const milestoneOrderSet = new Set()
  for (let i = 0; i < rawMilestones.length; i++) {
    const cleanedItem = cleanObject(rawMilestones[i], ALLOWLIST.milestones)
    if (!cleanedItem) { errors.push(`milestones[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`milestones[${i}].id: geçersiz UUID`); continue }
    if (idSets.milestones.has(cleanedItem.id)) { errors.push(`milestones[${i}].id: yinelenen UUID`); continue }
    idSets.milestones.add(cleanedItem.id)

    if (!idSets.goals.has(cleanedItem.goalId)) {
      errors.push(`milestones[${i}].goalId: goals tablosunda yok`)
    }
    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`milestones[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`milestones[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (typeof cleanedItem.description !== 'string' || cleanedItem.description.length > GOAL_DESC_MAX) {
      errors.push(`milestones[${i}].description: metin olmalı`)
    }
    if (cleanedItem.targetDate !== null && !isValidCalendarDateKey(cleanedItem.targetDate)) {
      errors.push(`milestones[${i}].targetDate: null veya YYYY-MM-DD olmalı`)
    }
    if (!VALID_MILESTONE_STATUSES.includes(cleanedItem.status)) {
      errors.push(`milestones[${i}].status: geçersiz`)
    }
    if (!isNonNegativeInteger(cleanedItem.order)) {
      errors.push(`milestones[${i}].order: negatif olmayan tam sayı olmalı`)
    } else {
      const key = `${cleanedItem.goalId}|${cleanedItem.order}`
      if (milestoneOrderSet.has(key)) {
        errors.push(`milestones[${i}].order: aynı goalId için yinelenen order`)
      }
      milestoneOrderSet.add(key)
    }
    if (cleanedItem.completedAt !== null && !isValidIsoDateTime(cleanedItem.completedAt)) {
      errors.push(`milestones[${i}].completedAt: null veya geçerli ISO 8601 olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`milestones[${i}].createdAt: geçersiz ISO 8601`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`milestones[${i}].updatedAt: geçersiz ISO 8601`)
    }

    cleaned.milestones.push(cleanedItem)
  }

  // Projects
  const rawProjects = Array.isArray(data.projects) ? data.projects : []
  for (let i = 0; i < rawProjects.length; i++) {
    const cleanedItem = cleanObject(rawProjects[i], ALLOWLIST.projects)
    if (!cleanedItem) { errors.push(`projects[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`projects[${i}].id: geçersiz UUID`); continue }
    if (idSets.projects.has(cleanedItem.id)) { errors.push(`projects[${i}].id: yinelenen UUID`); continue }
    idSets.projects.add(cleanedItem.id)

    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`projects[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`projects[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (typeof cleanedItem.description !== 'string' || cleanedItem.description.length > GOAL_DESC_MAX) {
      errors.push(`projects[${i}].description: metin olmalı`)
    }
    if (!VALID_PROJECT_STATUSES.includes(cleanedItem.status)) {
      errors.push(`projects[${i}].status: geçersiz`)
    }
    if (cleanedItem.goalId !== null && !idSets.goals.has(cleanedItem.goalId)) {
      errors.push(`projects[${i}].goalId: goals tablosunda yok`)
    }
    if (cleanedItem.milestoneId !== null && !idSets.milestones.has(cleanedItem.milestoneId)) {
      errors.push(`projects[${i}].milestoneId: milestones tablosunda yok`)
    }
    if (cleanedItem.targetDate !== null && !isValidCalendarDateKey(cleanedItem.targetDate)) {
      errors.push(`projects[${i}].targetDate: null veya YYYY-MM-DD olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`projects[${i}].createdAt: geçersiz ISO 8601`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`projects[${i}].updatedAt: geçersiz ISO 8601`)
    }

    cleaned.projects.push(cleanedItem)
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
    if (cleanedItem.goalId !== undefined && cleanedItem.goalId !== null && !idSets.goals.has(cleanedItem.goalId)) {
      errors.push(`tasks[${i}].goalId: goals tablosunda yok`)
    }
    if (cleanedItem.projectId !== undefined && cleanedItem.projectId !== null && !idSets.projects.has(cleanedItem.projectId)) {
      errors.push(`tasks[${i}].projectId: projects tablosunda yok`)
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

  // TakingActions (v2 yedeklerde olmayabilir -> boş dizi)
  const rawTakingActions = Array.isArray(data.takingActions) ? data.takingActions : []
  for (let i = 0; i < rawTakingActions.length; i++) {
    const item = rawTakingActions[i]
    const cleanedItem = cleanObject(item, ALLOWLIST.takingActions)
    if (!cleanedItem) { errors.push(`takingActions[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`takingActions[${i}].id: geçersiz UUID`); continue }
    if (idSets.takingActions.has(cleanedItem.id)) { errors.push(`takingActions[${i}].id: yinelenen UUID`); continue }
    idSets.takingActions.add(cleanedItem.id)

    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`takingActions[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`takingActions[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (!isValidCalendarDateKey(cleanedItem.actionDate)) {
      errors.push(`takingActions[${i}].actionDate: geçersiz YYYY-MM-DD formatı veya gerçek takvim tarihi değil`)
    }
    if (typeof cleanedItem.note !== 'string') {
      errors.push(`takingActions[${i}].note: metin (string) olmalı`)
    } else if (cleanedItem.note.length > NOTE_MAX) {
      errors.push(`takingActions[${i}].note: en fazla ${NOTE_MAX} karakter`)
    }
    if (cleanedItem.categoryId !== null && !idSets.categories.has(cleanedItem.categoryId)) {
      errors.push(`takingActions[${i}].categoryId: null veya geçerli bir kategori UUID olmalı`)
    }
    if (cleanedItem.goalId !== undefined && cleanedItem.goalId !== null && !idSets.goals.has(cleanedItem.goalId)) {
      errors.push(`takingActions[${i}].goalId: goals tablosunda yok`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`takingActions[${i}].createdAt: geçersiz ISO 8601 tarih-saat`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`takingActions[${i}].updatedAt: geçersiz ISO 8601 tarih-saat`)
    }
    if (!isPositiveInteger(cleanedItem.revision)) {
      errors.push(`takingActions[${i}].revision: 1 veya daha büyük tam sayı olmalı`)
    }
    if (!isBoolean(cleanedItem.isDeleted)) {
      errors.push(`takingActions[${i}].isDeleted: boolean olmalı`)
    }

    cleaned.takingActions.push(cleanedItem)
  }

  // Habits
  const rawHabits = Array.isArray(data.habits) ? data.habits : []
  for (let i = 0; i < rawHabits.length; i++) {
    const cleanedItem = cleanObject(rawHabits[i], ALLOWLIST.habits)
    if (!cleanedItem) { errors.push(`habits[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`habits[${i}].id: geçersiz UUID`); continue }
    if (idSets.habits.has(cleanedItem.id)) { errors.push(`habits[${i}].id: yinelenen UUID`); continue }
    idSets.habits.add(cleanedItem.id)

    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '') {
      errors.push(`habits[${i}].title: boş olamaz`)
    } else if (cleanedItem.title.length > TITLE_MAX) {
      errors.push(`habits[${i}].title: en fazla ${TITLE_MAX} karakter`)
    }
    if (typeof cleanedItem.description !== 'string' || cleanedItem.description.length > HABIT_DESC_MAX) {
      errors.push(`habits[${i}].description: metin olmalı`)
    }
    if (typeof cleanedItem.category !== 'string' || cleanedItem.category.length > CATEGORY_NAME_MAX) {
      errors.push(`habits[${i}].category: metin olmalı`)
    }
    if (!VALID_HABIT_FREQUENCIES.includes(cleanedItem.frequencyType)) {
      errors.push(`habits[${i}].frequencyType: geçersiz (daily/weekly/custom)`)
    }
    if (
      !Array.isArray(cleanedItem.targetDaysOfWeek) ||
      !cleanedItem.targetDaysOfWeek.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    ) {
      errors.push(`habits[${i}].targetDaysOfWeek: 0-6 arası tam sayı dizisi olmalı`)
    } else {
      cleanedItem.targetDaysOfWeek = [...cleanedItem.targetDaysOfWeek]
    }
    if (!Number.isInteger(cleanedItem.targetPerWeek) || cleanedItem.targetPerWeek < 1 || cleanedItem.targetPerWeek > 7) {
      errors.push(`habits[${i}].targetPerWeek: 1-7 arası tam sayı olmalı`)
    }
    if (cleanedItem.goalId !== null && !idSets.goals.has(cleanedItem.goalId)) {
      errors.push(`habits[${i}].goalId: goals tablosunda yok`)
    }
    if (!isBoolean(cleanedItem.archived)) {
      errors.push(`habits[${i}].archived: boolean olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`habits[${i}].createdAt: geçersiz ISO 8601`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`habits[${i}].updatedAt: geçersiz ISO 8601`)
    }

    cleaned.habits.push(cleanedItem)
  }

  // HabitLogs
  const rawHabitLogs = Array.isArray(data.habitLogs) ? data.habitLogs : []
  const habitDateKeys = new Set()
  for (let i = 0; i < rawHabitLogs.length; i++) {
    const cleanedItem = cleanObject(rawHabitLogs[i], ALLOWLIST.habitLogs)
    if (!cleanedItem) { errors.push(`habitLogs[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`habitLogs[${i}].id: geçersiz UUID`); continue }
    if (idSets.habitLogs.has(cleanedItem.id)) { errors.push(`habitLogs[${i}].id: yinelenen UUID`); continue }
    idSets.habitLogs.add(cleanedItem.id)

    if (!idSets.habits.has(cleanedItem.habitId)) {
      errors.push(`habitLogs[${i}].habitId: habits tablosunda yok`)
    }
    if (!isValidCalendarDateKey(cleanedItem.date)) {
      errors.push(`habitLogs[${i}].date: geçersiz YYYY-MM-DD`)
    } else {
      const composite = `${cleanedItem.habitId}|${cleanedItem.date}`
      if (habitDateKeys.has(composite)) {
        errors.push(`habitLogs[${i}]: aynı alışkanlık ve tarih için yinelenen kayıt`)
      }
      habitDateKeys.add(composite)
    }
    if (!VALID_HABIT_LOG_STATUSES.includes(cleanedItem.status)) {
      errors.push(`habitLogs[${i}].status: geçersiz (completed/skipped)`)
    }
    if (typeof cleanedItem.note !== 'string' || cleanedItem.note.length > HABIT_LOG_NOTE_MAX) {
      errors.push(`habitLogs[${i}].note: metin olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`habitLogs[${i}].createdAt: geçersiz ISO 8601`)
    }

    cleaned.habitLogs.push(cleanedItem)
  }

  // DailyPlans
  const rawDailyPlans = Array.isArray(data.dailyPlans) ? data.dailyPlans : []
  const seenPlanDates = new Set()
  for (let i = 0; i < rawDailyPlans.length; i++) {
    const cleanedItem = cleanObject(rawDailyPlans[i], ALLOWLIST.dailyPlans)
    if (!cleanedItem) { errors.push(`dailyPlans[${i}]: geçersiz nesne`); continue }

    if (!isValidCalendarDateKey(cleanedItem.date)) {
      errors.push(`dailyPlans[${i}].date: geçersiz YYYY-MM-DD`)
    } else if (seenPlanDates.has(cleanedItem.date)) {
      errors.push(`dailyPlans[${i}].date: yinelenen tarih (primary key)`)
    } else {
      seenPlanDates.add(cleanedItem.date)
    }

    if (!Array.isArray(cleanedItem.priorities)) {
      errors.push(`dailyPlans[${i}].priorities: dizi olmalı`)
    } else {
      const cleanedPriorities = []
      const seenPIds = new Set()
      for (let j = 0; j < cleanedItem.priorities.length; j++) {
        const p = cleanObject(cleanedItem.priorities[j], ALLOWLIST.dailyPlanPriority)
        if (!p) { errors.push(`dailyPlans[${i}].priorities[${j}]: geçersiz nesne`); continue }
        if (!isValidUUID(p.id) || seenPIds.has(p.id)) {
          errors.push(`dailyPlans[${i}].priorities[${j}].id: geçersiz veya yinelenen UUID`)
        } else {
          seenPIds.add(p.id)
        }
        if (typeof p.text !== 'string' || p.text.trim() === '' || p.text.length > PRIORITY_TEXT_MAX) {
          errors.push(`dailyPlans[${i}].priorities[${j}].text: geçersiz metin`)
        }
        if (p.taskId !== null && p.taskId !== undefined && !idSets.tasks.has(p.taskId)) {
          errors.push(`dailyPlans[${i}].priorities[${j}].taskId: tasks tablosunda yok`)
        }
        if (p.taskId === undefined) p.taskId = null
        if (!isBoolean(p.completed)) {
          errors.push(`dailyPlans[${i}].priorities[${j}].completed: boolean olmalı`)
        }
        cleanedPriorities.push(p)
      }
      cleanedItem.priorities = cleanedPriorities
    }

    if (typeof cleanedItem.focusNote !== 'string' || cleanedItem.focusNote.length > DAILY_NOTE_MAX) {
      errors.push(`dailyPlans[${i}].focusNote: metin olmalı`)
    }
    if (typeof cleanedItem.dailyNote !== 'string' || cleanedItem.dailyNote.length > DAILY_NOTE_MAX) {
      errors.push(`dailyPlans[${i}].dailyNote: metin olmalı`)
    }
    if (typeof cleanedItem.reflection !== 'string' || cleanedItem.reflection.length > DAILY_NOTE_MAX) {
      errors.push(`dailyPlans[${i}].reflection: metin olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`dailyPlans[${i}].createdAt: geçersiz ISO 8601`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`dailyPlans[${i}].updatedAt: geçersiz ISO 8601`)
    }

    cleaned.dailyPlans.push(cleanedItem)
  }

  // Notes
  const rawNotes = Array.isArray(data.notes) ? data.notes : []
  for (let i = 0; i < rawNotes.length; i++) {
    const cleanedItem = cleanObject(rawNotes[i], ALLOWLIST.notes)
    if (!cleanedItem) { errors.push(`notes[${i}]: geçersiz nesne`); continue }

    if (!isValidUUID(cleanedItem.id)) { errors.push(`notes[${i}].id: geçersiz UUID`); continue }
    if (idSets.notes.has(cleanedItem.id)) { errors.push(`notes[${i}].id: yinelenen UUID`); continue }
    idSets.notes.add(cleanedItem.id)

    if (typeof cleanedItem.title !== 'string' || cleanedItem.title.trim() === '' || cleanedItem.title.length > TITLE_MAX) {
      errors.push(`notes[${i}].title: geçersiz başlık`)
    }
    if (typeof cleanedItem.content !== 'string' || cleanedItem.content.length > NOTE_CONTENT_MAX) {
      errors.push(`notes[${i}].content: metin olmalı`)
    }
    if (typeof cleanedItem.category !== 'string' || cleanedItem.category.length > CATEGORY_NAME_MAX) {
      errors.push(`notes[${i}].category: metin olmalı`)
    }
    if (
      !Array.isArray(cleanedItem.tags) ||
      !cleanedItem.tags.every((t) => typeof t === 'string' && t.length > 0 && t.length <= TAG_MAX)
    ) {
      errors.push(`notes[${i}].tags: geçerli metin dizisi olmalı`)
    } else {
      cleanedItem.tags = [...cleanedItem.tags]
    }
    if (!isBoolean(cleanedItem.pinned)) {
      errors.push(`notes[${i}].pinned: boolean olmalı`)
    }
    if (!isBoolean(cleanedItem.archived)) {
      errors.push(`notes[${i}].archived: boolean olmalı`)
    }
    if (cleanedItem.linkedGoalId !== null && !idSets.goals.has(cleanedItem.linkedGoalId)) {
      errors.push(`notes[${i}].linkedGoalId: goals tablosunda yok`)
    }
    if (cleanedItem.linkedProjectId !== null && !idSets.projects.has(cleanedItem.linkedProjectId)) {
      errors.push(`notes[${i}].linkedProjectId: projects tablosunda yok`)
    }
    if (cleanedItem.linkedTaskId !== null && !idSets.tasks.has(cleanedItem.linkedTaskId)) {
      errors.push(`notes[${i}].linkedTaskId: tasks tablosunda yok`)
    }
    if (cleanedItem.dailyDate !== null && !isValidCalendarDateKey(cleanedItem.dailyDate)) {
      errors.push(`notes[${i}].dailyDate: null veya YYYY-MM-DD olmalı`)
    }
    if (!isValidIsoDateTime(cleanedItem.createdAt)) {
      errors.push(`notes[${i}].createdAt: geçersiz ISO 8601`)
    }
    if (!isValidIsoDateTime(cleanedItem.updatedAt)) {
      errors.push(`notes[${i}].updatedAt: geçersiz ISO 8601`)
    }

    cleaned.notes.push(cleanedItem)
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  /* ---------- 6. İlişkisel Bütünlük ---------- */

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

  const universityCats = cleaned.categories.filter(
    (c) => c.isSystem && c.systemKey === SYSTEM_CATEGORY_KEYS.UNIVERSITY && !c.isDeleted
  )
  if (universityCats.length !== 1) {
    errors.push(`Üniversite sistem kategorisi tam 1 adet aktif olmalı (mevcut: ${universityCats.length})`)
  }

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

  const activeTaskCount = cleaned.tasks.filter((t) => t.status === 'active' && !t.isDeleted).length
  if (activeTaskCount > MAX_ACTIVE_TASKS) {
    errors.push(`Aktif görev sayısı ${MAX_ACTIVE_TASKS}'ü geçemez (mevcut: ${activeTaskCount})`)
  }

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

  const sanitizedMeta = {
    app: meta.app,
    backupFormatVersion: meta.backupFormatVersion,
    dbSchemaVersion: meta.dbSchemaVersion,
    exportedAt: meta.exportedAt,
    counts: meta.counts,
  }
  if (meta.appVersion !== undefined) sanitizedMeta.appVersion = meta.appVersion
  if (meta.platform !== undefined) sanitizedMeta.platform = meta.platform

  return {
    valid: true,
    data: frozenData,
    meta: sanitizedMeta,
  }
}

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
      takingActions: 0,
      goals: 0,
      milestones: 0,
      projects: 0,
      habits: 0,
      habitLogs: 0,
      dailyPlans: 0,
      notes: 0,
      softDeletedCount: { categories: 0, tasks: 0, subtasks: 0, takingActions: 0, total: 0 },
    }
  }

  const cats = Array.isArray(data.categories) ? data.categories : []
  const tasks = Array.isArray(data.tasks) ? data.tasks : []
  const subtasks = Array.isArray(data.subtasks) ? data.subtasks : []
  const progressLogs = Array.isArray(data.progressLogs) ? data.progressLogs : []
  const activityLogs = Array.isArray(data.activityLogs) ? data.activityLogs : []
  const takingActions = Array.isArray(data.takingActions) ? data.takingActions : []
  const goals = Array.isArray(data.goals) ? data.goals : []
  const milestones = Array.isArray(data.milestones) ? data.milestones : []
  const projects = Array.isArray(data.projects) ? data.projects : []
  const habits = Array.isArray(data.habits) ? data.habits : []
  const habitLogs = Array.isArray(data.habitLogs) ? data.habitLogs : []
  const dailyPlans = Array.isArray(data.dailyPlans) ? data.dailyPlans : []
  const notes = Array.isArray(data.notes) ? data.notes : []

  const activeCategories = cats.filter((c) => !c.isDeleted)
  const activeTasks = tasks.filter((t) => !t.isDeleted)
  const activeSubtasks = subtasks.filter((s) => !s.isDeleted)
  const activeTakingActions = takingActions.filter((a) => !a.isDeleted)

  const softDeletedCategories = cats.filter((c) => c.isDeleted).length
  const softDeletedTasks = tasks.filter((t) => t.isDeleted).length
  const softDeletedSubtasks = subtasks.filter((s) => s.isDeleted).length
  const softDeletedTakingActions = takingActions.filter((a) => a.isDeleted).length

  return {
    categories: activeCategories.length,
    tasksTotal: activeTasks.length,
    tasksActive: activeTasks.filter((t) => t.status === 'active').length,
    tasksBacklog: activeTasks.filter((t) => t.status === 'backlog').length,
    tasksArchived: activeTasks.filter((t) => t.status === 'archived').length,
    subtasks: activeSubtasks.length,
    progressLogs: progressLogs.length,
    activityLogs: activityLogs.length,
    takingActions: activeTakingActions.length,
    goals: goals.length,
    milestones: milestones.length,
    projects: projects.length,
    habits: habits.length,
    habitLogs: habitLogs.length,
    dailyPlans: dailyPlans.length,
    notes: notes.length,
    softDeletedCount: {
      categories: softDeletedCategories,
      tasks: softDeletedTasks,
      subtasks: softDeletedSubtasks,
      takingActions: softDeletedTakingActions,
      total:
        softDeletedCategories +
        softDeletedTasks +
        softDeletedSubtasks +
        softDeletedTakingActions,
    },
  }
}
