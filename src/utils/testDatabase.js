// src/utils/testDatabase.js
// İzole test veritabanı yardımcıları: ProgressTestDB_<uuid>
// Gerçek database.js v2 şemasını birebir kullanır, üretim DB'sinden tamamen bağımsızdır.

import Dexie from 'dexie'
import { newId, withMeta, SYSTEM_CATEGORY_KEYS, systemKeyMigration } from '../db/database.js'

const TEST_DB_PREFIX = 'ProgressTestDB_'

const TEST_DEFAULT_CATEGORIES = [
  { name: 'Üniversite', color: '#2563eb', systemKey: SYSTEM_CATEGORY_KEYS.UNIVERSITY },
  { name: 'Yazılım', color: '#059669', systemKey: SYSTEM_CATEGORY_KEYS.SOFTWARE },
  { name: 'Yabancı Diller', color: '#d97706', systemKey: SYSTEM_CATEGORY_KEYS.LANGUAGES },
  { name: 'Elektronik', color: '#7c3aed', systemKey: SYSTEM_CATEGORY_KEYS.ELECTRONICS },
  { name: 'Kişisel Gelişim', color: '#0d9488', systemKey: SYSTEM_CATEGORY_KEYS.PERSONAL_GROWTH },
  { name: 'Spor', color: '#dc2626', systemKey: SYSTEM_CATEGORY_KEYS.SPORTS },
  { name: 'Kitaplar ve Okuma', color: '#4f46e5', systemKey: SYSTEM_CATEGORY_KEYS.BOOKS },
]

const V1_STORES = {
  categories: 'id, name, color, isSystem, updatedAt, revision, isDeleted',
  tasks:
    'id, categoryId, title, type, status, progress, useCustomWeights, createdAt, updatedAt, revision, completedAt, isDeleted',
  subtasks: 'id, taskId, title, progress, weight, order, updatedAt, revision, isDeleted',
  progressLogs: 'id, taskId, categoryId, previousProgress, newProgress, recordedAt',
  activityLogs: 'date, actionCount, updatedAt',
}

const V2_STORES = {
  categories: 'id, name, color, isSystem, systemKey, updatedAt, revision, isDeleted',
}

const V3_STORES = {
  takingActions: 'id, actionDate, categoryId, createdAt, updatedAt, revision, isDeleted',
}

const V4_STORES = {
  tasks:
    'id, categoryId, goalId, projectId, title, type, status, progress, useCustomWeights, createdAt, updatedAt, revision, completedAt, isDeleted',
  takingActions: 'id, actionDate, categoryId, goalId, createdAt, updatedAt, revision, isDeleted',
  goals: 'id, status, horizon, category, parentGoalId, targetDate',
  milestones: 'id, goalId, status, targetDate, [goalId+order]',
  projects: 'id, goalId, milestoneId, status, targetDate',
  habits: 'id, category, goalId, archived',
  habitLogs: 'id, habitId, date, &[habitId+date]',
  dailyPlans: 'date, updatedAt',
  notes: 'id, category, *tags, pinned, archived, linkedGoalId, linkedProjectId, linkedTaskId, dailyDate, updatedAt',
}

/**
 * Her test için benzersiz geçici veritabanı adı üretir.
 */
export function createUniqueTestDbName(label = '') {
  const uuid = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : newId()
  return label ? `${TEST_DB_PREFIX}${label}_${uuid}` : `${TEST_DB_PREFIX}${uuid}`
}

/**
 * Sürüm 1 şemalı test veritabanı örneği oluşturur (migration testleri için).
 */
export function createV1TestDatabase(dbName = createUniqueTestDbName('v1')) {
  const testDb = new Dexie(dbName)
  testDb.version(1).stores(V1_STORES)
  return testDb
}

/**
 * Sürüm 2 şemalı test veritabanı örneği oluşturur (v2 -> v3 migration testleri için).
 */
export function createV2TestDatabase(dbName = createUniqueTestDbName('v2'), { seed = true } = {}) {
  const testDb = new Dexie(dbName)
  testDb.version(1).stores(V1_STORES)
  testDb
    .version(2)
    .stores(V2_STORES)
    .upgrade((tx) =>
      tx
        .table('categories')
        .toCollection()
        .modify((category) => {
          const changes = systemKeyMigration(category)
          if (changes) Object.assign(category, changes)
        })
    )
  if (seed) {
    testDb.on('populate', (tx) => {
      tx.table('categories').bulkAdd(
        TEST_DEFAULT_CATEGORIES.map((c) => withMeta({ ...c, isSystem: true }))
      )
    })
  }
  return testDb
}

/**
 * Sürüm 3 şemalı test veritabanı örneği oluşturur (v3 -> v4 migration testleri için).
 */
export function createV3TestDatabase(dbName = createUniqueTestDbName('v3'), { seed = true } = {}) {
  const testDb = new Dexie(dbName)
  testDb.version(1).stores(V1_STORES)
  testDb
    .version(2)
    .stores(V2_STORES)
    .upgrade((tx) =>
      tx
        .table('categories')
        .toCollection()
        .modify((category) => {
          const changes = systemKeyMigration(category)
          if (changes) Object.assign(category, changes)
        })
    )
  testDb.version(3).stores(V3_STORES)
  if (seed) {
    testDb.on('populate', (tx) => {
      tx.table('categories').bulkAdd(
        TEST_DEFAULT_CATEGORIES.map((c) => withMeta({ ...c, isSystem: true }))
      )
    })
  }
  return testDb
}

/**
 * Gerçek database.js ile birebir aynı v1 + v2 + v3 + v4 şemalı test veritabanı örneği oluşturur.
 */
export function createTestDatabase(dbName = createUniqueTestDbName(), { seed = true } = {}) {
  const testDb = new Dexie(dbName)

  testDb.version(1).stores(V1_STORES)

  testDb
    .version(2)
    .stores(V2_STORES)
    .upgrade((tx) =>
      tx
        .table('categories')
        .toCollection()
        .modify((category) => {
          const changes = systemKeyMigration(category)
          if (changes) Object.assign(category, changes)
        })
    )

  testDb.version(3).stores(V3_STORES)
  testDb.version(4).stores(V4_STORES)

  if (seed) {
    testDb.on('populate', (tx) => {
      tx.table('categories').bulkAdd(
        TEST_DEFAULT_CATEGORIES.map((c) => withMeta({ ...c, isSystem: true }))
      )
    })
  }

  return testDb
}

/**
 * Benzersiz isimli izole test veritabanı oluşturur ve açar.
 */
export async function openIsolatedTestDatabase(label = '', options = {}) {
  const dbName = createUniqueTestDbName(label)
  const testDb = createTestDatabase(dbName, options)
  await testDb.open()
  return testDb
}

/**
 * Açık test veritabanı bağlantısını kapatır ve veritabanını IndexedDB'den siler.
 * Açık bağlantı varken silme yapılmaz.
 */
export async function cleanupTestDatabase(testDb) {
  if (!testDb) return
  const dbName = testDb.name
  try {
    if (testDb.isOpen()) {
      await testDb.close()
    }
  } finally {
    await Dexie.delete(dbName)
  }
}

/**
 * İzole bir test veritabanı ile çalışır ve iş bitiminde (hata olsa bile) kapatıp siler.
 */
export async function withTestDatabase(label, fn, options = {}) {
  const testDb = await openIsolatedTestDatabase(label, options)
  try {
    return await fn(testDb)
  } finally {
    await cleanupTestDatabase(testDb)
  }
}

/**
 * IndexedDB'de kalmış ProgressTestDB_* veritabanlarının isimlerini döndürür.
 */
export async function listRemainingTestDatabases() {
  const names = await Dexie.getDatabaseNames()
  return names.filter((name) => name.startsWith(TEST_DB_PREFIX))
}
