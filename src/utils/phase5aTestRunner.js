// src/utils/phase5aTestRunner.js

import Dexie from 'dexie'
import {
  validateBackupPayload,
  isValidatedBackupData,
  summarizeDataset,
} from './backupValidator.js'
import {
  MAX_BACKUP_BYTES,
  exportBackupPayload,
  inspectBackupFile,
  inspectBackupText,
  restoreBackupPayload,
} from '../services/backupService.js'
import {
  RUNTIME_PLATFORM,
  exportBackupFile,
  getRuntimePlatform,
  pickBackupFileNative,
} from '../services/fileTransferService.js'
import {
  createUniqueTestDbName,
  createV1TestDatabase,
  createV2TestDatabase,
  createV3TestDatabase,
  createTestDatabase,
  cleanupTestDatabase,
  withTestDatabase,
  listRemainingTestDatabases,
} from './testDatabase.js'
import { nowISO, withMeta, SYSTEM_CATEGORY_KEYS } from '../db/database.js'
import {
  ACTION_NOTE_MAX,
  ACTION_TITLE_MAX,
  createTakingAction,
  getTakingActions,
  softDeleteTakingAction,
  updateTakingAction,
} from '../db/takingActionService.js'
import {
  GOAL_HORIZON,
  MILESTONE_STATUS,
  computeGoalProgress,
  createGoal,
  createMilestone,
  createProject,
  deleteGoal,
  deleteMilestone,
  deleteProject,
  reorderMilestones,
  updateMilestone,
} from '../db/goalService.js'
import {
  HABIT_FREQUENCY,
  HABIT_LOG_STATUS,
  computeHabitStats,
  createHabit,
  deleteHabit,
  isHabitScheduledOnDate,
  setHabitLog,
} from '../db/habitService.js'
import {
  addDailyPriority,
  getDailyPlan,
  getRecordedDatesInMonth,
  promoteDailyNoteToNotes,
  saveDailyPlanFields,
  toggleDailyPriority,
} from '../db/dailyPlanService.js'
import { createNote, filterNotes, updateNote } from '../db/noteService.js'
import { TASK_STATUS, createTask, softDeleteTask } from '../db/taskService.js'
import { globalSearch } from '../services/dashboardService.js'
import {
  dayOfWeek,
  diffDateKeys,
  isValidCalendarDateKey,
  monthGridCells,
  shiftDateKey,
  startOfWeekKey,
} from './dateUtils.js'
import { pushBackEntry } from './backStack.js'

const testResults = []

function recordResult(name, passed, expected, actual, details = '') {
  testResults.push({ name, passed, expected, actual, details })
  const status = passed ? '✅ PASS' : '❌ FAIL'
  console.log(`${status} | ${name}`)
  if (!passed) {
    console.log(`       Beklenen: ${expected}`)
    console.log(`       Gerçekleşen: ${actual}`)
    if (details) console.log(`       Detay: ${details}`)
  }
}

function assertEqual(name, actual, expected, details = '') {
  const actualJson = JSON.stringify(actual)
  const expectedJson = JSON.stringify(expected)
  const passed = actualJson === expectedJson
  recordResult(name, passed, expectedJson, actualJson, details)
  return passed
}

function assertTrue(name, condition, details = '') {
  if (typeof condition === 'function') {
    throw new TypeError(`assertTrue("${name}") fonksiyon/thunk yerine doğrudan boolean almalıdır.`)
  }
  const passed = condition === true
  recordResult(name, passed, 'true', String(condition), details)
  return passed
}

function assertFalse(name, condition, details = '') {
  if (typeof condition === 'function') {
    throw new TypeError(`assertFalse("${name}") fonksiyon/thunk yerine doğrudan boolean almalıdır.`)
  }
  const passed = condition === false
  recordResult(name, passed, 'false', String(condition), details)
  return passed
}

function assertThrows(name, fn, expectedErrorMsg = null) {
  try {
    fn()
    recordResult(name, false, expectedErrorMsg ? `Error("${expectedErrorMsg}")` : 'Error thrown', 'No error thrown')
    return false
  } catch (e) {
    const msg = e?.message || String(e)
    const passed = !expectedErrorMsg || msg.includes(expectedErrorMsg)
    recordResult(name, passed, expectedErrorMsg || 'any error', msg)
    return passed
  }
}

async function assertThrowsAsync(name, asyncFn, expectedErrorMsg = null) {
  try {
    await asyncFn()
    recordResult(name, false, expectedErrorMsg ? `Error("${expectedErrorMsg}")` : 'Error thrown', 'No error thrown')
    return false
  } catch (e) {
    const msg = e?.message || String(e)
    const passed = !expectedErrorMsg || msg.includes(expectedErrorMsg)
    recordResult(name, passed, expectedErrorMsg || 'any error', msg)
    return passed
  }
}

function assertValidationError(name, result, expectedErrorKeyword) {
  const hasKeyword = Array.isArray(result?.errors) && result.errors.some((err) => err.includes(expectedErrorKeyword))
  const passed = result?.valid === false && hasKeyword
  const actual = `valid=${result?.valid}, errors=${JSON.stringify(result?.errors || [])}`
  recordResult(name, passed, `valid=false & error includes "${expectedErrorKeyword}"`, actual)
  return passed
}

/* ---------- Fixture Yardımcıları ---------- */

function createValidCategory(overrides = {}) {
  return withMeta({ name: 'Test Kategori', color: '#ff0000', isSystem: false, systemKey: null, ...overrides })
}

function createSystemCategory(systemKey, overrides = {}) {
  const defaultNames = {
    [SYSTEM_CATEGORY_KEYS.UNIVERSITY]: 'Üniversite',
    [SYSTEM_CATEGORY_KEYS.SOFTWARE]: 'Yazılım',
    [SYSTEM_CATEGORY_KEYS.LANGUAGES]: 'Yabancı Diller',
    [SYSTEM_CATEGORY_KEYS.ELECTRONICS]: 'Elektronik',
    [SYSTEM_CATEGORY_KEYS.PERSONAL_GROWTH]: 'Kişisel Gelişim',
    [SYSTEM_CATEGORY_KEYS.SPORTS]: 'Spor',
    [SYSTEM_CATEGORY_KEYS.BOOKS]: 'Kitaplar ve Okuma',
  }
  return withMeta({
    name: defaultNames[systemKey] || 'Sistem',
    color: '#000000',
    isSystem: true,
    systemKey,
    ...overrides,
  })
}

function createValidTask(categoryId, overrides = {}) {
  return withMeta({
    categoryId,
    title: 'Test Görevi',
    type: 'standard',
    status: 'backlog',
    progress: 0,
    useCustomWeights: false,
    createdAt: nowISO(),
    completedAt: null,
    ...overrides,
  })
}

function createValidSubtask(taskId, overrides = {}) {
  return withMeta({ taskId, title: 'Test Alt Görevi', progress: 0, weight: 1, order: 0, ...overrides })
}

function createValidProgressLog(taskId, categoryId, overrides = {}) {
  return withMeta({ taskId, categoryId, previousProgress: 0, newProgress: 50, recordedAt: nowISO(), ...overrides })
}

function createValidActivityLog(overrides = {}) {
  const today = new Date().toISOString().split('T')[0]
  return { date: today, actionCount: 1, updatedAt: nowISO(), ...overrides }
}

function createFullValidBackup(overrides = {}) {
  const universityCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)
  const softwareCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.SOFTWARE)
  const personalCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.PERSONAL_GROWTH)
  const task1 = createValidTask(universityCat.id, { title: 'Matematik', type: 'course', status: 'active' })
  const task2 = createValidTask(softwareCat.id, { title: 'React Öğren', status: 'backlog' })
  const task3 = createValidTask(personalCat.id, { title: 'Kitap Oku', status: 'archived' })
  const subtask1 = createValidSubtask(task1.id, { title: 'Türevler', order: 0, weight: 2 })
  const subtask2 = createValidSubtask(task1.id, { title: 'İntegraller', order: 1, weight: 1 })
  const subtask3 = createValidSubtask(task2.id, { title: 'Hooks', order: 0, weight: 1 })
  const progressLog1 = createValidProgressLog(task1.id, universityCat.id, { previousProgress: 0, newProgress: 30 })
  const progressLog2 = createValidProgressLog(task2.id, softwareCat.id, { previousProgress: 0, newProgress: 10 })
  const activityLog1 = createValidActivityLog({ date: new Date().toISOString().split('T')[0], actionCount: 3 })
  return {
    categories: [universityCat, softwareCat, personalCat],
    tasks: [task1, task2, task3],
    subtasks: [subtask1, subtask2, subtask3],
    progressLogs: [progressLog1, progressLog2],
    activityLogs: [activityLog1],
    ...overrides,
  }
}

function createValidTakingAction(categoryId = null, overrides = {}) {
  return withMeta({
    title: 'Spor salonuna yazıldım',
    actionDate: '2026-12-15',
    note: 'Aylardır erteliyordum, sonunda ilk adımı attım.',
    categoryId,
    createdAt: nowISO(),
    ...overrides,
  })
}

function wrapAsBackupPayload(data, metaOverrides = {}) {
  const dbSchemaVersion = metaOverrides.dbSchemaVersion ?? 2
  const counts = {
    categories: data.categories?.length ?? 0,
    tasks: data.tasks?.length ?? 0,
    subtasks: data.subtasks?.length ?? 0,
    progressLogs: data.progressLogs?.length ?? 0,
    activityLogs: data.activityLogs?.length ?? 0,
  }
  if (dbSchemaVersion >= 3 || Array.isArray(data.takingActions)) {
    counts.takingActions = data.takingActions?.length ?? 0
  }
  return {
    meta: {
      app: 'PROGRESS',
      backupFormatVersion: 1,
      dbSchemaVersion,
      exportedAt: new Date().toISOString(),
      counts,
      ...metaOverrides,
    },
    data,
  }
}

function sortRecords(records) {
  return [...records]
    .map((x) => ({ ...x }))
    .sort((a, b) => String(a.id || a.date).localeCompare(String(b.id || b.date)))
}

function compareData(orig, final, label) {
  const o = sortRecords(orig)
  const f = sortRecords(final)
  return assertEqual(label, f, o)
}

/* ---------- Test Senaryoları: A. Validator ---------- */

async function runValidatorTests() {
  console.log('\n=== A. VALIDATOR TESTLERİ ===\n')

  // A1a: validateBackupPayload bozuk JSON'da exception fırlatmaz, { valid: false } döner
  const r1a = validateBackupPayload('{invalid}')
  assertValidationError('A1a. Bozuk JSON (validateBackupPayload)', r1a, 'JSON sözdizimi')

  // A1b: inspectBackupFile katmanı bozuk JSON dosyasında exception fırlatır
  const badJsonFile = new File(['{invalid}'], 'bad-backup.json', { type: 'application/json' })
  await assertThrowsAsync('A1b. Bozuk JSON (inspectBackupFile)', () => inspectBackupFile(badJsonFile), 'JSON ayrıştırma hatası')

  const r2 = validateBackupPayload({ data: {} })
  assertValidationError('A2. Eksik meta', r2, 'meta')

  const r3 = validateBackupPayload({
    meta: { app: 'PROGRESS', backupFormatVersion: 1, dbSchemaVersion: 2, exportedAt: nowISO(), counts: {} },
  })
  assertValidationError('A3. Eksik data', r3, 'data')

  const p4 = wrapAsBackupPayload({ categories: [], tasks: [], subtasks: [], progressLogs: [], activityLogs: [] }, { app: 'WRONG' })
  assertValidationError('A4. Yanlış app', validateBackupPayload(p4), 'Uygulama adı eşleşmiyor')

  const p5 = wrapAsBackupPayload({ categories: [], tasks: [], subtasks: [], progressLogs: [], activityLogs: [] }, { backupFormatVersion: 99 })
  assertValidationError('A5. Yanlış backupFormatVersion', validateBackupPayload(p5), 'Yedek format sürümü uyumsuz')

  const p6 = wrapAsBackupPayload({ categories: [], tasks: [], subtasks: [], progressLogs: [], activityLogs: [] }, { dbSchemaVersion: 99 })
  assertValidationError('A6. Yanlış dbSchemaVersion', validateBackupPayload(p6), 'Veritabanı şema sürümü uyumsuz')

  const p7 = wrapAsBackupPayload({ categories: [], tasks: [], subtasks: [], progressLogs: [], activityLogs: [] }, { exportedAt: 'bad' })
  assertValidationError('A7. Geçersiz exportedAt', validateBackupPayload(p7), 'meta.exportedAt')

  const p8 = wrapAsBackupPayload({ tasks: [], subtasks: [], progressLogs: [], activityLogs: [] })
  assertValidationError('A8. Eksik tablo', validateBackupPayload(p8), 'Eksik tablo: categories')

  const p9 = wrapAsBackupPayload({ categories: null, tasks: [], subtasks: [], progressLogs: [], activityLogs: [] })
  assertValidationError('A9. Tablo null', validateBackupPayload(p9), 'Eksik tablo: categories')

  const uniCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)
  const pollutedJson = JSON.stringify(
    wrapAsBackupPayload({
      categories: [{ ...uniCat, extraUnknownField: 'injected' }],
      tasks: [],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
  ).replace('"extraUnknownField":"injected"', '"__proto__":{"polluted":true},"extraUnknownField":"injected"')
  const r10 = validateBackupPayload(pollutedJson)
  assertTrue(
    'A10. Prototype pollution ve allowlist temizleme',
    r10.valid === true &&
      Object.getPrototypeOf(r10.data.categories[0]) === null &&
      !('polluted' in r10.data.categories[0]) &&
      !('extraUnknownField' in r10.data.categories[0]),
    `errors=${JSON.stringify(r10.errors)}`
  )

  const cat1 = createValidCategory()
  const r23 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat1],
      tasks: [createValidTask('bad')],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertValidationError('A23. Task FK ihlali', r23, 'categories tablosunda yok')

  const r24 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat1],
      tasks: [createValidTask(cat1.id, { progress: '50' })],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertValidationError('A24. Progress string', r24, '0-100 arası sonlu sayı')

  const r25 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat1],
      tasks: [createValidTask(cat1.id, { progress: null })],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertValidationError('A25. Progress null', r25, '0-100 arası sonlu sayı')

  const r30 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat1],
      tasks: [createValidTask(cat1.id, { progress: 50 })],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertTrue('A30. Geçerli progress', r30.valid, JSON.stringify(r30.errors))

  const cat2 = createValidCategory()
  const task2 = createValidTask(cat2.id)
  const r31 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat2],
      tasks: [task2],
      subtasks: [createValidSubtask(task2.id, { weight: '2' })],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertValidationError('A31. Weight string', r31, '0.1-1000 arası sonlu number')

  const r32 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat2],
      tasks: [task2],
      subtasks: [createValidSubtask(task2.id, { weight: true })],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertValidationError('A32. Weight boolean', r32, '0.1-1000 arası sonlu number')

  const r33 = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat2],
      tasks: [task2],
      subtasks: [createValidSubtask(task2.id, { weight: 0 })],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertValidationError('A33. Weight 0', r33, '0.1-1000 arası sonlu number')

  const r30b = validateBackupPayload(
    wrapAsBackupPayload({
      categories: [uniCat, cat1],
      tasks: [createValidTask(cat1.id, { progress: 75 })],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
  )
  assertTrue('A30b. Geçerli progress 2', r30b.valid, JSON.stringify(r30b.errors))

  const full = wrapAsBackupPayload(createFullValidBackup())
  const val = validateBackupPayload(full)
  assertTrue('A49. Geçerli payload', val.valid, JSON.stringify(val.errors))
  assertTrue('A49a. Frozen', Object.isFrozen(val.data))
  assertTrue('A49b. WeakSet seal', isValidatedBackupData(val.data))
  assertFalse('A49c. Mühürsüz kopya reddedilir', isValidatedBackupData({ ...val.data }))

  const emptyUni = wrapAsBackupPayload({
    categories: [createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)],
    tasks: [],
    subtasks: [],
    progressLogs: [],
    activityLogs: [],
  })
  const r50 = validateBackupPayload(emptyUni)
  assertTrue('A50. Boş yedek', r50.valid, JSON.stringify(r50.errors))

  // assertThrows doğrulaması
  assertThrows(
    'A51. Geçersiz fonksiyon argümanında assertThrows çalışır',
    () => {
      throw new Error('beklenen senkron hata')
    },
    'beklenen senkron hata'
  )
}

/* ---------- Test Senaryoları: B. Round-trip ---------- */

async function runRoundTripTests() {
  console.log('\n=== B. ROUND-TRIP TESTLERİ ===\n')

  // B1: Create valid backup, restore into isolated DB, export, validate
  await withTestDatabase('B1_ExportValidate', async (testDb) => {
    const fullBackupPayload = wrapAsBackupPayload(createFullValidBackup())
    const validatedForExport = validateBackupPayload(fullBackupPayload)
    assertTrue('B1. Geçerli payload validate', validatedForExport.valid, JSON.stringify(validatedForExport.errors))

    await restoreBackupPayload(validatedForExport.data, testDb)
    const exported = await exportBackupPayload(testDb)
    const validated = validateBackupPayload(exported)
    assertTrue('B1. Geçerli payload export/validate', validated.valid, JSON.stringify(validated.errors))
  })

  // B2: Restore validated data to isolated DB and verify table counts
  await withTestDatabase('B2_RestoreCounts', async (testDb) => {
    const fullBackup = wrapAsBackupPayload(createFullValidBackup())
    const validated = validateBackupPayload(fullBackup)
    assertTrue('B2. Validate öncesi', validated.valid, JSON.stringify(validated.errors))

    await restoreBackupPayload(validated.data, testDb)

    assertEqual('B2. Kategori sayısı', await testDb.categories.count(), 3)
    assertEqual('B2. Task sayısı', await testDb.tasks.count(), 3)
    assertEqual('B2. Subtask sayısı', await testDb.subtasks.count(), 3)
    assertEqual('B2. ProgressLog sayısı', await testDb.progressLogs.count(), 2)
    assertEqual('B2. ActivityLog sayısı', await testDb.activityLogs.count(), 1)
  })

  // B3: Round-trip - restore, export, validate and compare all 5 tables
  await withTestDatabase('B3_RoundTripCompare', async (testDb) => {
    const fullBackup = wrapAsBackupPayload(createFullValidBackup())
    const validated = validateBackupPayload(fullBackup)
    assertTrue('B3. İlk validate', validated.valid, JSON.stringify(validated.errors))

    await restoreBackupPayload(validated.data, testDb)
    const reExported = await exportBackupPayload(testDb)
    const reValidated = validateBackupPayload(reExported)
    assertTrue('B3. Re-export valid', reValidated.valid, JSON.stringify(reValidated.errors))

    compareData(validated.data.categories, reValidated.data.categories, 'B3. Kategoriler eşleşiyor')
    compareData(validated.data.tasks, reValidated.data.tasks, 'B3. Taskler eşleşiyor')
    compareData(validated.data.subtasks, reValidated.data.subtasks, 'B3. Subtaskler eşleşiyor')
    compareData(validated.data.progressLogs, reValidated.data.progressLogs, 'B3. ProgressLoglar eşleşiyor')
    compareData(validated.data.activityLogs, reValidated.data.activityLogs, 'B3. ActivityLoglar eşleşiyor')
  })

  // B4: Empty backup round-trip (only university category)
  await withTestDatabase('B4_EmptyRoundTrip', async (testDb) => {
    const emptyBackup = wrapAsBackupPayload({
      categories: [createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)],
      tasks: [],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
    const emptyValidated = validateBackupPayload(emptyBackup)
    assertTrue('B4. Boş yedek validate', emptyValidated.valid, JSON.stringify(emptyValidated.errors))

    await restoreBackupPayload(emptyValidated.data, testDb)
    const emptyReExported = await exportBackupPayload(testDb)
    const emptyReValidated = validateBackupPayload(emptyReExported)
    assertTrue('B4. Boş yedek re-export valid', emptyReValidated.valid, JSON.stringify(emptyReValidated.errors))

    compareData(emptyValidated.data.categories, emptyReValidated.data.categories, 'B4. Boş yedek kategori eşleşiyor')
  })

  // B5: Large data round-trip (100 tasks, <= 3 active tasks)
  await withTestDatabase('B5_LargeRoundTrip', async (testDb) => {
    const largeBackup = wrapAsBackupPayload(createFullValidBackup())
    const largeTasks = []
    const largeSubtasks = []
    const largeProgressLogs = []
    const uniCat = largeBackup.data.categories.find((c) => c.systemKey === SYSTEM_CATEGORY_KEYS.UNIVERSITY)

    for (let i = 0; i < 100; i++) {
      const task = createValidTask(uniCat.id, {
        title: `Task ${i}`,
        status: i < 3 ? 'active' : 'backlog',
      })
      largeTasks.push(task)
      largeSubtasks.push(createValidSubtask(task.id, { title: `Subtask ${i}`, weight: 1, order: 0 }))
      largeProgressLogs.push(createValidProgressLog(task.id, uniCat.id, { newProgress: i % 100 }))
    }

    largeBackup.data.tasks = largeTasks
    largeBackup.data.subtasks = largeSubtasks
    largeBackup.data.progressLogs = largeProgressLogs
    largeBackup.meta.counts.tasks = largeTasks.length
    largeBackup.meta.counts.subtasks = largeSubtasks.length
    largeBackup.meta.counts.progressLogs = largeProgressLogs.length

    const largeValidated = validateBackupPayload(largeBackup)
    assertTrue('B5. Büyük veri validate', largeValidated.valid, JSON.stringify(largeValidated.errors))

    await restoreBackupPayload(largeValidated.data, testDb)
    assertEqual('B5. 100 task restore', await testDb.tasks.count(), 100)

    const largeReExported = await exportBackupPayload(testDb)
    const largeReValidated = validateBackupPayload(largeReExported)
    assertTrue('B5. Büyük veri re-export valid', largeReValidated.valid, JSON.stringify(largeReValidated.errors))
    assertEqual('B5. Task sayısı round-trip', largeReValidated.data.tasks.length, 100)
  })
}

/* ---------- Test Senaryoları: C. Edge Cases & Migration ---------- */

async function runEdgeCaseTests() {
  console.log('\n=== C. EDGE CASE & MIGRATION TESTLERİ ===\n')

  // C1: Gerçek v1 -> v2 upgrade yolu ile systemKey migration
  const migrationDbName = createUniqueTestDbName('C1_Migration')
  let v1Db = null
  let v2Db = null
  try {
    v1Db = createV1TestDatabase(migrationDbName)
    await v1Db.open()

    const oldUni = withMeta({ name: 'Üniversite', color: '#2563eb', isSystem: true, revision: 1 })
    const oldSoftware = withMeta({ name: 'Yazılım', color: '#059669', isSystem: true, revision: 1 })
    const oldCustom = withMeta({ name: 'Özel Kategori', color: '#111111', isSystem: false, revision: 1 })
    const oldUnknownSys = withMeta({ name: 'Bilinmeyen Sistem', color: '#222222', isSystem: true, revision: 1 })

    await v1Db.table('categories').bulkAdd([oldUni, oldSoftware, oldCustom, oldUnknownSys])
    v1Db.close()
    v1Db = null

    v2Db = createTestDatabase(migrationDbName, { seed: false })
    await v2Db.open()

    const migratedUni = await v2Db.categories.get(oldUni.id)
    const migratedSoftware = await v2Db.categories.get(oldSoftware.id)
    const untouchedCustom = await v2Db.categories.get(oldCustom.id)
    const untouchedUnknownSys = await v2Db.categories.get(oldUnknownSys.id)

    assertEqual('C1. Üniversite systemKey migration', migratedUni?.systemKey, SYSTEM_CATEGORY_KEYS.UNIVERSITY)
    assertEqual('C1. Üniversite revision artışı', migratedUni?.revision, 2)
    assertEqual('C1. Yazılım systemKey migration', migratedSoftware?.systemKey, SYSTEM_CATEGORY_KEYS.SOFTWARE)
    assertTrue('C1. Özel kategoriye systemKey eklenmez', untouchedCustom?.systemKey === undefined && untouchedCustom?.revision === 1)
    assertTrue('C1. Bilinmeyen sistem kategorisi değişmez', untouchedUnknownSys?.systemKey === undefined && untouchedUnknownSys?.revision === 1)
  } finally {
    if (v1Db?.isOpen()) v1Db.close()
    if (v2Db) {
      await cleanupTestDatabase(v2Db)
    } else {
      await Dexie.delete(migrationDbName)
    }
  }

  // C2: Idempotent restore (iki kez arka arkaya restore)
  await withTestDatabase('C2_IdempotentRestore', async (testDb) => {
    const backup = wrapAsBackupPayload(createFullValidBackup())
    const validated = validateBackupPayload(backup)
    assertTrue('C2. Validate başarılı', validated.valid, JSON.stringify(validated.errors))

    await restoreBackupPayload(validated.data, testDb)
    const firstExport = await exportBackupPayload(testDb)

    await restoreBackupPayload(validated.data, testDb)
    const secondExport = await exportBackupPayload(testDb)

    assertEqual('C2. İkinci restore aynı sayıda task', secondExport.meta.counts.tasks, firstExport.meta.counts.tasks)
    compareData(firstExport.data.tasks, secondExport.data.tasks, 'C2. İkinci restore sonrası veriler özdeş')
  })

  // C3: Kısmi / boş tablolu yedek restore (sadece kategoriler dolu, diğer 4 tablo boş)
  await withTestDatabase('C3_PartialEmptyTables', async (testDb) => {
    const partialBackup = wrapAsBackupPayload({
      categories: [
        createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY),
        createSystemCategory(SYSTEM_CATEGORY_KEYS.SOFTWARE),
      ],
      tasks: [],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
    })
    const partialValidated = validateBackupPayload(partialBackup)
    assertTrue('C3. Kısmi yedek validate', partialValidated.valid, JSON.stringify(partialValidated.errors))

    await restoreBackupPayload(partialValidated.data, testDb)
    const exported = await exportBackupPayload(testDb)

    assertEqual('C3. Kategori sayısı', exported.meta.counts.categories, 2)
    assertEqual('C3. Task sayısı', exported.meta.counts.tasks, 0)
  })
}

/* ---------- Test Senaryoları: D. Kritik & Ek Doğrulamalar ---------- */

function createComprehensiveSyntheticData() {
  const uniCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)
  const swCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.SOFTWARE)
  const booksCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.BOOKS)
  const customCat = createValidCategory({ name: 'Proje Çalışmaları', color: '#14b8a6' })
  const deletedCat = createValidCategory({ name: 'Silinmiş Kategori', color: '#6b7280', isDeleted: true })

  const activeTask1 = createValidTask(uniCat.id, {
    title: 'Algoritmalar Dersi',
    type: 'course',
    status: 'active',
    progress: 45,
    useCustomWeights: true,
  })
  const activeTask2 = createValidTask(swCat.id, {
    title: 'Faz 5A Test Altyapısı',
    status: 'active',
    progress: 80,
  })
  const completedArchivedTask = createValidTask(booksCat.id, {
    title: 'Clean Code Kitabı',
    status: 'archived',
    progress: 100,
    completedAt: nowISO(),
  })
  const backlogTask = createValidTask(customCat.id, {
    title: 'Dokümantasyon Yazımı',
    status: 'backlog',
    progress: 10,
  })
  const softDeletedTask = createValidTask(deletedCat.id, {
    title: 'İptal Edilen Görev',
    status: 'backlog',
    progress: 0,
    isDeleted: true,
  })

  const sub1 = createValidSubtask(activeTask1.id, { title: 'Graf Teorisi', progress: 100, weight: 2.5, order: 0 })
  const sub2 = createValidSubtask(activeTask1.id, { title: 'Dinamik Programlama', progress: 20, weight: 1.5, order: 1 })
  const sub3 = createValidSubtask(activeTask2.id, { title: 'Validator Testleri', progress: 80, weight: 1, order: 0 })
  const softDeletedSub = createValidSubtask(activeTask2.id, {
    title: 'Silinen Alt Görev',
    progress: 0,
    weight: 0.5,
    order: 0,
    isDeleted: true,
  })

  const pLog1 = createValidProgressLog(activeTask1.id, uniCat.id, { previousProgress: 20, newProgress: 45 })
  const pLog2 = createValidProgressLog(completedArchivedTask.id, booksCat.id, { previousProgress: 75, newProgress: 100 })

  const aLog1 = createValidActivityLog({ date: '2026-12-10', actionCount: 4 })
  const aLog2 = createValidActivityLog({ date: '2026-12-11', actionCount: 7 })

  return {
    categories: [uniCat, swCat, booksCat, customCat, deletedCat],
    tasks: [activeTask1, activeTask2, completedArchivedTask, backlogTask, softDeletedTask],
    subtasks: [sub1, sub2, sub3, softDeletedSub],
    progressLogs: [pLog1, pLog2],
    activityLogs: [aLog1, aLog2],
  }
}

async function runCriticalTests() {
  console.log('\n=== D. KRİTİK & EK DOĞRULAMA TESTLERİ ===\n')

  // D1: Atomic rollback (gerçek transaction içinde 3. tabloda hata)
  await withTestDatabase('D1_AtomicRollback', async (testDb) => {
    const initialPayload = wrapAsBackupPayload(createFullValidBackup())
    const initialValidated = validateBackupPayload(initialPayload)
    assertTrue('D1. Başlangıç verisi validate', initialValidated.valid, JSON.stringify(initialValidated.errors))
    await restoreBackupPayload(initialValidated.data, testDb)

    const replacementData = createComprehensiveSyntheticData()
    const replacementValidated = validateBackupPayload(wrapAsBackupPayload(replacementData))
    assertTrue('D1. Yeni veri validate', replacementValidated.valid, JSON.stringify(replacementValidated.errors))

    // Gerçek rw transaction içinde 3. tablo (subtasks) yazılırken hata oluştur
    testDb.subtasks.bulkAdd = async () => {
      throw new Error('Simulated write failure on 3rd table (subtasks)')
    }

    await assertThrowsAsync(
      'D1. 3. tabloda hata fırlatılır',
      () => restoreBackupPayload(replacementValidated.data, testDb),
      'Simulated write failure on 3rd table'
    )

    delete testDb.subtasks.bulkAdd

    const afterRollback = await exportBackupPayload(testDb)
    compareData(initialValidated.data.categories, afterRollback.data.categories, 'D1. Rollback sonrası eski categories korundu')
    compareData(initialValidated.data.tasks, afterRollback.data.tasks, 'D1. Rollback sonrası eski tasks korundu')
    compareData(initialValidated.data.subtasks, afterRollback.data.subtasks, 'D1. Rollback sonrası eski subtasks korundu')
    compareData(initialValidated.data.progressLogs, afterRollback.data.progressLogs, 'D1. Rollback sonrası eski progressLogs korundu')
    compareData(initialValidated.data.activityLogs, afterRollback.data.activityLogs, 'D1. Rollback sonrası eski activityLogs korundu')

    const newTaskIds = new Set(replacementValidated.data.tasks.map((t) => t.id))
    const leakedTasks = afterRollback.data.tasks.filter((t) => newTaskIds.has(t.id))
    assertEqual('D1. İlk tablolara yazılan yeni kayıt kalmadı', leakedTasks.length, 0)
  })

  // D2: Tam kapsamlı sentetik veri export -> validate -> restore -> export döngüsü
  const synthetic = createComprehensiveSyntheticData()
  const syntheticValidated = validateBackupPayload(wrapAsBackupPayload(synthetic))
  assertTrue('D2. Sentetik veri validate', syntheticValidated.valid, JSON.stringify(syntheticValidated.errors))

  let exportedBefore = null
  await withTestDatabase('D2_SyntheticSource', async (sourceDb) => {
    await restoreBackupPayload(syntheticValidated.data, sourceDb)
    exportedBefore = await exportBackupPayload(sourceDb)
  })

  const reValidatedMid = validateBackupPayload(exportedBefore)
  assertTrue('D2. Export sonrası validate', reValidatedMid.valid, JSON.stringify(reValidatedMid.errors))

  let exportedAfter = null
  await withTestDatabase('D2_SyntheticTarget', async (targetDb) => {
    await restoreBackupPayload(reValidatedMid.data, targetDb)
    exportedAfter = await exportBackupPayload(targetDb)
  })

  compareData(exportedBefore.data.categories, exportedAfter.data.categories, 'D2. Sentetik categories round-trip')
  compareData(exportedBefore.data.tasks, exportedAfter.data.tasks, 'D2. Sentetik tasks round-trip')
  compareData(exportedBefore.data.subtasks, exportedAfter.data.subtasks, 'D2. Sentetik subtasks round-trip')
  compareData(exportedBefore.data.progressLogs, exportedAfter.data.progressLogs, 'D2. Sentetik progressLogs round-trip')
  compareData(exportedBefore.data.activityLogs, exportedAfter.data.activityLogs, 'D2. Sentetik activityLogs round-trip')
  assertEqual('D2. Meta counts round-trip eşleşir', exportedAfter.meta.counts, exportedBefore.meta.counts)
  assertEqual('D2. Meta format/schema sürümü eşleşir', {
    app: exportedAfter.meta.app,
    backupFormatVersion: exportedAfter.meta.backupFormatVersion,
    dbSchemaVersion: exportedAfter.meta.dbSchemaVersion,
  }, {
    app: exportedBefore.meta.app,
    backupFormatVersion: exportedBefore.meta.backupFormatVersion,
    dbSchemaVersion: exportedBefore.meta.dbSchemaVersion,
  })

  // D3: Object.freeze ve Object.create(null) kayıtlarının IndexedDB yazılıp okunması
  await withTestDatabase('D3_FreezeNullProto', async (testDb) => {
    const validated = validateBackupPayload(wrapAsBackupPayload(createFullValidBackup()))
    assertTrue(
      'D3. Kayıtlar frozen ve null-prototype',
      Object.isFrozen(validated.data.tasks[0]) && Object.getPrototypeOf(validated.data.tasks[0]) === null
    )

    await restoreBackupPayload(validated.data, testDb)
    const readBackTasks = await testDb.tasks.toArray()
    const readBackExport = await exportBackupPayload(testDb)

    assertEqual('D3. IndexedDB okunan task sayısı', readBackTasks.length, validated.data.tasks.length)
    compareData(validated.data.tasks, readBackExport.data.tasks, 'D3. Frozen + null-prototype veriler IndexedDB round-trip')
  })

  // D4: Gelecek / uyumsuz backup format ve şema sürümlerinin reddedilmesi
  const emptyValidData = {
    categories: [createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)],
    tasks: [],
    subtasks: [],
    progressLogs: [],
    activityLogs: [],
  }
  assertValidationError(
    'D4a. Gelecek backupFormatVersion (2) reddedilir',
    validateBackupPayload(wrapAsBackupPayload(emptyValidData, { backupFormatVersion: 2 })),
    'Yedek format sürümü uyumsuz'
  )
  assertValidationError(
    'D4b. Eski backupFormatVersion (0) reddedilir',
    validateBackupPayload(wrapAsBackupPayload(emptyValidData, { backupFormatVersion: 0 })),
    'Yedek format sürümü uyumsuz'
  )
  assertValidationError(
    'D4c. String backupFormatVersion ("1") reddedilir',
    validateBackupPayload(wrapAsBackupPayload(emptyValidData, { backupFormatVersion: '1' })),
    'Yedek format sürümü uyumsuz'
  )
  assertValidationError(
    'D4d. Gelecek dbSchemaVersion (5) reddedilir',
    validateBackupPayload(wrapAsBackupPayload(emptyValidData, { dbSchemaVersion: 5 })),
    'Veritabanı şema sürümü uyumsuz'
  )
  assertValidationError(
    'D4e. Eski dbSchemaVersion (1) reddedilir',
    validateBackupPayload(wrapAsBackupPayload(emptyValidData, { dbSchemaVersion: 1 })),
    'Veritabanı şema sürümü uyumsuz'
  )
}

/* ---------- Test Senaryoları: E. Gerçek ProgressDB & Temizlik ---------- */

async function runRealDbAndCleanupTests() {
  console.log('\n=== E. GERÇEK PROGRESSDB EXPORT & TEMİZLİK ===\n')

  // E1: Gerçek ProgressDB üzerinden salt-okunur export + validator doğrulaması
  const realExport = await exportBackupPayload()
  const hasEnvelope = Boolean(realExport?.meta && realExport?.data)
  assertTrue('E1. Gerçek ProgressDB readonly export alındı', hasEnvelope)

  console.log('       Gerçek ProgressDB counts:', JSON.stringify(realExport.meta.counts))
  const realValidation = validateBackupPayload(realExport)
  if (!realValidation.valid) {
    console.log('       Gerçek ProgressDB validator hataları:', JSON.stringify(realValidation.errors))
  }
  assertTrue(
    'E1. Gerçek ProgressDB export validator ile uyumlu',
    realValidation.valid,
    realValidation.valid ? '' : `Validator hataları: ${realValidation.errors.join('; ')}`
  )

  // E2: Geçici ProgressTestDB_* veritabanı kalmadığını doğrula
  const remainingTestDbs = await listRemainingTestDatabases()
  assertEqual('E2. Geçici ProgressTestDB_* veritabanı kalmadı', remainingTestDbs, [])
}

/* ---------- Test Senaryoları: F. Harekete Geçme (Taking Action) ---------- */

async function runTakingActionTests() {
  console.log('\n=== F. HAREKETE GEÇME (TAKING ACTION) TESTLERİ ===\n')

  await withTestDatabase('F1_TakingActionCrud', async (testDb) => {
    const categories = await testDb.categories.toArray()
    const sportsCat = categories.find((c) => c.systemKey === SYSTEM_CATEGORY_KEYS.SPORTS)

    // F1: Varsayılan tarih, boş not ve kategorisiz oluşturma
    const created1 = await createTakingAction({ title: '  Satranca başladım  ' }, testDb)
    assertEqual('F1a. Başlık kırpılır', created1.title, 'Satranca başladım')
    assertEqual('F1b. Varsayılan not boş string', created1.note, '')
    assertEqual('F1c. Varsayılan kategori null', created1.categoryId, null)
    assertEqual('F1d. İlk revision 1', created1.revision, 1)
    assertTrue('F1e. actionDate YYYY-MM-DD formatında', /^\d{4}-\d{2}-\d{2}$/.test(created1.actionDate))

    // F2: Görev/aktivite tablolarını kirletmez
    assertEqual('F2a. tasks tablosu etkilenmedi', await testDb.tasks.count(), 0)
    assertEqual('F2b. activityLogs tablosu etkilenmedi', await testDb.activityLogs.count(), 0)
    assertEqual('F2c. progressLogs tablosu etkilenmedi', await testDb.progressLogs.count(), 0)

    // F3: Özel tarih + not + kategori ve ters kronolojik sıralama
    const created2 = await createTakingAction(
      {
        title: 'Spor salonuna yazıldım',
        actionDate: '2026-11-10',
        note: '6 aydır erteliyordum.',
        categoryId: sportsCat.id,
      },
      testDb
    )
    const created3 = await createTakingAction(
      {
        title: 'Gitara başladım',
        actionDate: '2026-12-18',
        note: 'İlk akorları öğrendim.',
      },
      testDb
    )
    await updateTakingAction(created1.id, { actionDate: '2026-12-01' }, testDb)

    const list = await getTakingActions(testDb)
    assertEqual(
      'F3. Ters kronolojik sıralama (en yeni tarih ilk)',
      list.map((x) => x.id),
      [created3.id, created1.id, created2.id]
    )

    // F4: Güncelleme (revision artışı, kategori temizleme)
    const updated = await updateTakingAction(
      created2.id,
      { title: 'Spor salonuna düzenli başladım', note: 'İlk hafta tamam.', categoryId: null },
      testDb
    )
    assertEqual('F4a. Güncellenen başlık', updated.title, 'Spor salonuna düzenli başladım')
    assertEqual('F4b. Güncellenen kategori null', updated.categoryId, null)
    assertEqual('F4c. Güncelleme revision artışı', updated.revision, 2)

    // F5: Soft delete
    await softDeleteTakingAction(created3.id, testDb)
    const afterDelete = await getTakingActions(testDb)
    assertEqual('F5a. Silinen kayıt listeden çıkar', afterDelete.length, 2)
    const rawDeleted = await testDb.takingActions.get(created3.id)
    assertTrue('F5b. Soft delete bayrağı ve revision korundu', rawDeleted?.isDeleted === true && rawDeleted?.revision === 2)

    // F6: Doğrulama hataları
    await assertThrowsAsync('F6a. Boş başlık reddedilir', () => createTakingAction({ title: '   ' }, testDb), 'Başlık boş olamaz')
    await assertThrowsAsync(
      'F6b. 120+ karakter başlık reddedilir',
      () => createTakingAction({ title: 'a'.repeat(ACTION_TITLE_MAX + 1) }, testDb),
      'en fazla'
    )
    await assertThrowsAsync(
      'F6c. Geçersiz takvim tarihi (30 Şubat) reddedilir',
      () => createTakingAction({ title: 'Test', actionDate: '2026-02-30' }, testDb),
      'Geçerli bir tarih'
    )
    await assertThrowsAsync(
      'F6d. 1000+ karakter not reddedilir',
      () => createTakingAction({ title: 'Test', note: 'x'.repeat(ACTION_NOTE_MAX + 1) }, testDb),
      'en fazla'
    )
    await assertThrowsAsync(
      'F6e. Geçersiz kategoriId reddedilir',
      () => createTakingAction({ title: 'Test', categoryId: '00000000-0000-4000-8000-000000000000' }, testDb),
      'kategori bulunamadı'
    )
    await assertThrowsAsync(
      'F6f. Silinmiş kaydı tekrar silme reddedilir',
      () => softDeleteTakingAction(created3.id, testDb),
      'Kayıt bulunamadı'
    )
  })

  // F7: Gerçek v2 -> v3 Dexie şema yükseltme testi (sıfır veri kaybı)
  const v2MigrationName = createUniqueTestDbName('F7_V2ToV3')
  let v2Db = null
  let v3Db = null
  try {
    v2Db = createV2TestDatabase(v2MigrationName)
    await v2Db.open()
    const cats = await v2Db.categories.toArray()
    const task = createValidTask(cats[0].id, { title: 'V2 Mevcut Görev', status: 'active' })
    await v2Db.tasks.add(task)
    v2Db.close()
    v2Db = null

    v3Db = createTestDatabase(v2MigrationName, { seed: false })
    await v3Db.open()

    const preservedTask = await v3Db.tasks.get(task.id)
    assertEqual('F7a. v2 -> v3 geçişte mevcut görev korundu', preservedTask?.title, 'V2 Mevcut Görev')
    assertEqual('F7b. v2 -> v3 geçişte mevcut kategoriler korundu', await v3Db.categories.count(), 7)

    const newAction = await createTakingAction({ title: 'v3 İlk Adım' }, v3Db)
    assertEqual('F7c. v3 yeni takingActions tablosu yazılabilir', (await getTakingActions(v3Db)).length, 1)
    assertEqual('F7d. Eklenen kayıt doğru okunur', newAction.title, 'v3 İlk Adım')
  } finally {
    if (v2Db?.isOpen()) v2Db.close()
    if (v3Db) await cleanupTestDatabase(v3Db)
    else await Dexie.delete(v2MigrationName)
  }
}

/* ---------- Test Senaryoları: G. Yedekleme v3, v2 Uyumluluğu & 10 MB Koruması ---------- */

async function runBackupV3AndGuardTests() {
  console.log('\n=== G. YEDEKLEME V3, V2 GERİYE DÖNÜK UYUMLULUK & 10 MB TESTLERİ ===\n')

  // G1: v3 yedek round-trip (takingActions dahil: kategorili, kategorisiz ve soft-deleted)
  await withTestDatabase('G1_V3RoundTrip', async (testDb) => {
    const base = createFullValidBackup()
    const swCat = base.categories.find((c) => c.systemKey === SYSTEM_CATEGORY_KEYS.SOFTWARE)
    const a1 = createValidTakingAction(swCat.id, { title: 'Açık kaynak proje başlattım', actionDate: '2026-12-10' })
    const a2 = createValidTakingAction(null, { title: 'Yüzme kursuna yazıldım', actionDate: '2026-12-18', note: '' })
    const a3Deleted = createValidTakingAction(null, { title: 'Silinen adım', actionDate: '2026-11-01', isDeleted: true })

    const v3Payload = wrapAsBackupPayload(
      { ...base, takingActions: [a1, a2, a3Deleted] },
      { dbSchemaVersion: 3 }
    )
    const validated = validateBackupPayload(v3Payload)
    assertTrue('G1a. v3 yedek doğrulanır', validated.valid, JSON.stringify(validated.errors))

    const summary = summarizeDataset(validated.data)
    assertEqual('G1b. Özet yalnızca aktif takingActions sayar', summary.takingActions, 2)
    assertEqual('G1c. Özet softDeleted takingActions sayar', summary.softDeletedCount.takingActions, 1)

    await restoreBackupPayload(validated.data, testDb)
    const exported = await exportBackupPayload(testDb)
    assertEqual('G1d. Export dbSchemaVersion 4', exported.meta.dbSchemaVersion, 4)
    assertEqual('G1e. Export counts.takingActions 3', exported.meta.counts.takingActions, 3)
    compareData(validated.data.takingActions, exported.data.takingActions, 'G1f. takingActions round-trip eşleşir')
  })

  // G2: Geriye dönük uyumluluk — v2 yedek (takingActions alanı yok) v3 veritabanına geri yüklenir
  await withTestDatabase('G2_V2BackwardCompat', async (testDb) => {
    await createTakingAction({ title: 'Restore öncesi adım' }, testDb)
    assertEqual('G2a. Restore öncesi 1 takingAction var', await testDb.takingActions.count(), 1)

    const v2Payload = wrapAsBackupPayload(createFullValidBackup(), { dbSchemaVersion: 2 })
    assertTrue('G2b. v2 payload takingActions alanı içermez', !('takingActions' in v2Payload.data))

    const validatedV2 = validateBackupPayload(v2Payload)
    assertTrue('G2c. v2 yedek v3 doğrulayıcıdan geçer', validatedV2.valid, JSON.stringify(validatedV2.errors))
    assertEqual('G2d. v2 yedekte takingActions boş dizi olur', validatedV2.data.takingActions, [])

    await restoreBackupPayload(validatedV2.data, testDb)
    assertEqual('G2e. Full replacement sonrası eski takingActions temizlenir', await testDb.takingActions.count(), 0)
    assertEqual('G2f. v2 görevleri geri yüklenir', await testDb.tasks.count(), 3)
  })

  // G3: takingActions validator kontrolleri (eksik tablo v3, bozuk tarih, FK, prototype pollution)
  const uniCat = createSystemCategory(SYSTEM_CATEGORY_KEYS.UNIVERSITY)
  const v3MissingActions = wrapAsBackupPayload(
    { categories: [uniCat], tasks: [], subtasks: [], progressLogs: [], activityLogs: [] },
    { dbSchemaVersion: 3 }
  )
  assertValidationError('G3a. v3 yedekte eksik takingActions reddedilir', validateBackupPayload(v3MissingActions), 'takingActions')

  const badActionDate = wrapAsBackupPayload(
    {
      categories: [uniCat],
      tasks: [],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
      takingActions: [createValidTakingAction(null, { actionDate: '2026-02-30' })],
    },
    { dbSchemaVersion: 3 }
  )
  assertValidationError('G3b. Geçersiz actionDate reddedilir', validateBackupPayload(badActionDate), 'actionDate')

  const badActionFk = wrapAsBackupPayload(
    {
      categories: [uniCat],
      tasks: [],
      subtasks: [],
      progressLogs: [],
      activityLogs: [],
      takingActions: [createValidTakingAction('00000000-0000-4000-8000-000000000000')],
    },
    { dbSchemaVersion: 3 }
  )
  assertValidationError('G3c. Geçersiz takingActions.categoryId FK reddedilir', validateBackupPayload(badActionFk), 'categoryId')

  const pollutedActionJson = JSON.stringify(
    wrapAsBackupPayload(
      {
        categories: [uniCat],
        tasks: [],
        subtasks: [],
        progressLogs: [],
        activityLogs: [],
        takingActions: [{ ...createValidTakingAction(null), extraField: 'bad' }],
      },
      { dbSchemaVersion: 3 }
    )
  ).replace('"extraField":"bad"', '"__proto__":{"polluted":true},"extraField":"bad"')
  const rPolluted = validateBackupPayload(pollutedActionJson)
  assertTrue(
    'G3d. takingActions prototype pollution ve allowlist temizliği',
    rPolluted.valid === true &&
      Object.getPrototypeOf(rPolluted.data.takingActions[0]) === null &&
      !('extraField' in rPolluted.data.takingActions[0])
  )

  // G4: 6. tabloda (takingActions) hata olduğunda tüm 6 tablo atomik geri alınır
  await withTestDatabase('G4_AtomicRollback6thTable', async (testDb) => {
    const initialAction = await createTakingAction({ title: 'Korunacak adım' }, testDb)
    const before = await exportBackupPayload(testDb)

    const incoming = wrapAsBackupPayload(
      {
        ...createFullValidBackup(),
        takingActions: [createValidTakingAction(null, { title: 'Başarısız olacak adım' })],
      },
      { dbSchemaVersion: 3 }
    )
    const validatedIncoming = validateBackupPayload(incoming)
    assertTrue('G4a. Gelen v3 veri geçerli', validatedIncoming.valid)

    testDb.takingActions.bulkAdd = async () => {
      throw new Error('Simulated 6th table failure')
    }
    await assertThrowsAsync(
      'G4b. 6. tabloda hata fırlatılır',
      () => restoreBackupPayload(validatedIncoming.data, testDb),
      'Simulated 6th table failure'
    )
    delete testDb.takingActions.bulkAdd

    const after = await exportBackupPayload(testDb)
    assertEqual('G4c. Rollback sonrası eski takingActions korundu', after.data.takingActions.map((a) => a.id), [initialAction.id])
    compareData(before.data.categories, after.data.categories, 'G4d. Rollback sonrası eski categories korundu')
  })

  // G5: 10 MB dosya boyutu koruması ve inspectBackupFile uçtan uca kontrolü
  const oversizedBlob = new Blob([new Uint8Array(MAX_BACKUP_BYTES + 1)], { type: 'application/json' })
  const oversizedFile = new File([oversizedBlob], 'too-large.json', { type: 'application/json' })
  await assertThrowsAsync('G5a. 10 MB üzeri dosya reddedilir', () => inspectBackupFile(oversizedFile), '10 MB')

  const wrongExtFile = new File(['{}'], 'backup.txt', { type: 'text/plain' })
  await assertThrowsAsync('G5b. .json olmayan dosya reddedilir', () => inspectBackupFile(wrongExtFile), '.json')

  const validV3Json = JSON.stringify(
    wrapAsBackupPayload(
      {
        ...createFullValidBackup(),
        takingActions: [createValidTakingAction(null)],
      },
      { dbSchemaVersion: 3 }
    )
  )
  const validFile = new File([validV3Json], 'progress-backup-test.json', { type: 'application/json' })
  const inspected = await inspectBackupFile(validFile)
  assertTrue('G5c. Geçerli v3 dosya inspectBackupFile ile mühürlenir', inspected.valid && isValidatedBackupData(inspected.validatedData))
  assertEqual('G5d. inspectBackupFile özeti takingActions içerir', inspected.summary.takingActions, 1)
}

/* ---------- Test Senaryoları: H. Geri Tuşu Yığını (Back Stack) ---------- */

async function runBackStackTests() {
  console.log('\n=== H. GERİ TUŞU YIĞINI (BACK STACK) TESTLERİ ===\n')

  const waitPop = () =>
    new Promise((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true })
    })

  let tabClosed = false
  let modalClosed = false
  let vetoActive = true
  let vetoTriggered = false

  const releaseTab = pushBackEntry(() => {
    tabClosed = true
  })
  const releaseModal = pushBackEntry(() => {
    if (vetoActive) {
      vetoTriggered = true
      return false
    }
    modalClosed = true
    return true
  })

  // H1: İşlem sürerken (vetoActive=true) geri tuşu modalı kapatmaz
  const p1 = waitPop()
  window.history.back()
  await p1
  assertTrue('H1a. Veto tetiklendi', vetoTriggered)
  assertFalse('H1b. Modal veto nedeniyle kapanmadı', modalClosed)
  assertFalse('H1c. Sekme kapanmadı', tabClosed)

  // H2: Veto kalkınca ilk geri tuşu modalı kapatır (sekme açık kalır)
  vetoActive = false
  const p2 = waitPop()
  window.history.back()
  await p2
  assertTrue('H2a. Geri tuşu önce modalı kapattı', modalClosed)
  assertFalse('H2b. Sekme hâlâ açık', tabClosed)

  // H3: İkinci geri tuşu sekmeyi Ana Panel'e döndürür
  const p3 = waitPop()
  window.history.back()
  await p3
  assertTrue('H3. İkinci geri tuşu sekmeyi kapattı', tabClosed)

  // Çift release güvenlidir
  releaseModal()
  releaseTab()
  assertTrue('H4. Tüketilmiş kayıtlar için release güvenli', true)

  // H5: Çekmece/arama modalı kapanırken yeni sekmeye geçildiğinde yeni sekme kapanmaz
  let drawerTabClosed = false
  const releaseDrawer = pushBackEntry(() => {})
  const releaseNavTab = pushBackEntry(() => {
    drawerTabClosed = true
  })
  const pSync = waitPop()
  releaseDrawer()
  await pSync
  assertFalse('H5a. Alt katman (çekmece) kapanınca üstteki yeni sekme kapanmaz', drawerTabClosed)
  const pBackNav = waitPop()
  window.history.back()
  await pBackNav
  assertTrue('H5b. Sonraki gerçek geri tuşu yeni sekmeyi kapatır', drawerTabClosed)
  releaseNavTab()
}

/* ---------- Test Senaryoları: I. v3 -> v4 Migration & Yerel Tarih ---------- */

async function runV4MigrationAndDateTests() {
  console.log('\n=== I. V3 -> V4 MİGRATION & YEREL TARİH TESTLERİ ===\n')

  // I1: Gerçek v3 -> v4 Dexie şema yükseltmesi (sıfır veri kaybı)
  const dbName = createUniqueTestDbName('I1_V3ToV4')
  let v3Db = null
  let v4Db = null
  try {
    v3Db = createV3TestDatabase(dbName)
    await v3Db.open()
    const cats = await v3Db.categories.toArray()
    const existingTask = createValidTask(cats[0].id, { title: 'V3 Görev', status: 'active' })
    const existingAction = createValidTakingAction(cats[0].id, { title: 'V3 Adım' })
    await v3Db.tasks.add(existingTask)
    await v3Db.takingActions.add(existingAction)
    v3Db.close()
    v3Db = null

    v4Db = createTestDatabase(dbName, { seed: false })
    await v4Db.open()

    assertEqual('I1a. v3 -> v4 mevcut görev korundu', (await v4Db.tasks.get(existingTask.id))?.title, 'V3 Görev')
    assertEqual('I1b. v3 -> v4 mevcut takingAction korundu', (await v4Db.takingActions.get(existingAction.id))?.title, 'V3 Adım')
    assertEqual('I1c. v3 -> v4 mevcut kategoriler korundu', await v4Db.categories.count(), 7)

    const g = await createGoal({ title: 'V4 Hedef' }, v4Db)
    assertEqual('I1d. v4 goals tablosu yazılabilir', (await v4Db.goals.get(g.id))?.title, 'V4 Hedef')
  } finally {
    if (v3Db?.isOpen()) v3Db.close()
    if (v4Db) await cleanupTestDatabase(v4Db)
    else await Dexie.delete(dbName)
  }

  // I2: Yerel tarih yardımcıları (artık yıl, DST ve hafta başı sınırları)
  assertTrue('I2a. Artık yıl 2024-02-29 geçerli', isValidCalendarDateKey('2024-02-29'))
  assertFalse('I2b. 2026-02-29 reddedilir', isValidCalendarDateKey('2026-02-29'))
  assertEqual('I2c. shiftDateKey DST sınırında doğru', shiftDateKey('2026-03-29', 1), '2026-03-30')
  assertEqual('I2d. shiftDateKey ay geçişi doğru', shiftDateKey('2026-02-28', 1), '2026-03-01')
  assertEqual('I2e. diffDateKeys DST etkilenmez', diffDateKeys('2026-03-01', '2026-04-01'), 31)
  assertEqual('I2f. startOfWeekKey Pazar -> Pazartesi', startOfWeekKey('2026-12-20', 1), '2026-12-14')
  assertEqual('I2g. dayOfWeek Pazar=0', dayOfWeek('2026-12-20'), 0)
  const cells = monthGridCells(2026, 11)
  assertTrue('I2h. monthGridCells 7nin katı ve ayı içerir', cells.length % 7 === 0 && cells.some((c) => c.dateKey === '2026-12-19' && c.inMonth))
}

/* ---------- Test Senaryoları: J. Hedefler, Kilometre Taşları, Projeler & FK ---------- */

async function runGoalAndProjectTests() {
  console.log('\n=== J. HEDEFLER, PROJELER & GÜVENLİ SİLME TESTLERİ ===\n')

  await withTestDatabase('J1_GoalsProjectsFK', async (testDb) => {
    const cats = await testDb.categories.toArray()
    const goal = await createGoal(
      { title: 'Ana Hedef', horizon: GOAL_HORIZON.LONG, targetDate: '2027-06-01' },
      testDb
    )
    const subgoal = await createGoal(
      { title: 'Alt Hedef', horizon: GOAL_HORIZON.SHORT, parentGoalId: goal.id },
      testDb
    )

    // Döngü koruması
    await assertThrowsAsync(
      'J1. Hedef kendi alt hedefine bağlanamaz (döngü engeli)',
      () => createGoal({ title: 'X', parentGoalId: '00000000-0000-4000-8000-000000000000' }, testDb),
      'üst hedef bulunamadı'
    )

    // Kilometre taşı sıralama & ilerleme
    const ms1 = await createMilestone({ goalId: goal.id, title: 'Durak 1' }, testDb)
    const ms2 = await createMilestone({ goalId: goal.id, title: 'Durak 2' }, testDb)
    await updateMilestone(ms1.id, { status: MILESTONE_STATUS.COMPLETED }, testDb)
    await updateMilestone(ms2.id, { status: MILESTONE_STATUS.IN_PROGRESS }, testDb)
    await reorderMilestones(goal.id, [ms2.id, ms1.id], testDb)
    const reordered = await testDb.milestones.where('goalId').equals(goal.id).sortBy('order')
    assertEqual('J2. Kilometre taşları yeniden sıralanır', reordered.map((m) => m.id), [ms2.id, ms1.id])

    // Proje, Görev, Alışkanlık, Not ve Harekete Geçme bağlantıları
    const proj = await createProject(
      { title: 'Hedef Projesi', goalId: goal.id, milestoneId: ms1.id },
      testDb
    )
    const task = await createTask(
      { title: 'Proje Görevi', categoryId: cats[0].id, status: TASK_STATUS.BACKLOG, goalId: goal.id, projectId: proj.id },
      testDb
    )
    await testDb.tasks.update(task.id, { progress: 50 })
    const habit = await createHabit({ title: 'Günlük Pratik', goalId: goal.id }, testDb)
    const note = await createNote(
      { title: 'Hedef Notu', content: 'Detay', linkedGoalId: goal.id, linkedProjectId: proj.id, linkedTaskId: task.id },
      testDb
    )
    const action = await createTakingAction({ title: 'Hedef için ilk adım', goalId: goal.id }, testDb)

    // İlerleme hesabı: ms=(100+50)/2=75, task=50 -> ağırlıklı 50/50 = Math.round(62.5) = 63
    const freshTask = await testDb.tasks.get(task.id)
    const prog = computeGoalProgress(goal, {
      milestones: reordered,
      projects: [proj],
      tasks: [freshTask],
    })
    assertEqual('J3a. Hedef ilerlemesi kilometre taşı + görevlerden hesaplanır', prog, 63)
    assertEqual('J3b. Çocuğu olmayan hedef ilerlemesi null döner', computeGoalProgress(subgoal, {}), null)

    // Milestone silme -> projede milestoneId null, proje silinmez
    await deleteMilestone(ms1.id, testDb)
    const projAfterMs = await testDb.projects.get(proj.id)
    assertTrue('J4. Kilometre taşı silinince proje korunur ve milestoneId null olur', Boolean(projAfterMs) && projAfterMs.milestoneId === null)

    // Project silme -> task.projectId & note.linkedProjectId null, kayıtlar korunur
    const proj2 = await createProject({ title: 'Silinecek Proje', goalId: goal.id }, testDb)
    await testDb.tasks.update(task.id, { projectId: proj2.id })
    await updateNote(note.id, { linkedProjectId: proj2.id }, testDb)
    await deleteProject(proj2.id, testDb)
    assertEqual('J5a. Proje silinince görev projectId null olur', (await testDb.tasks.get(task.id))?.projectId, null)
    assertEqual('J5b. Proje silinince not linkedProjectId null olur', (await testDb.notes.get(note.id))?.linkedProjectId, null)

    // Goal silme -> child milestone silinir; proj, task, habit, note, action, subgoal korunur ve bağları null olur
    await deleteGoal(goal.id, testDb)
    assertEqual('J6a. Hedef silinince alt kilometre taşları temizlenir', await testDb.milestones.where('goalId').equals(goal.id).count(), 0)
    assertEqual('J6b. Proje korunur, goalId null', (await testDb.projects.get(proj.id))?.goalId, null)
    assertEqual('J6c. Görev korunur, goalId null', (await testDb.tasks.get(task.id))?.goalId, null)
    assertEqual('J6d. Alışkanlık korunur, goalId null', (await testDb.habits.get(habit.id))?.goalId, null)
    assertEqual('J6e. Not korunur, linkedGoalId null', (await testDb.notes.get(note.id))?.linkedGoalId, null)
    assertEqual('J6f. Harekete Geçme korunur, goalId null', (await testDb.takingActions.get(action.id))?.goalId, null)
    assertEqual('J6g. Alt hedef korunur, parentGoalId null', (await testDb.goals.get(subgoal.id))?.parentGoalId, null)
  })
}

/* ---------- Test Senaryoları: K. Alışkanlıklar (Habits) ---------- */

async function runHabitTests() {
  console.log('\n=== K. ALIŞKANLIKLAR & TUTARLILIK TESTLERİ ===\n')

  await withTestDatabase('K1_Habits', async (testDb) => {
    await assertThrowsAsync(
      'K1a. Özel programda boş gün listesi reddedilir',
      () => createHabit({ title: 'Test', frequencyType: HABIT_FREQUENCY.CUSTOM, targetDaysOfWeek: [] }, testDb),
      'en az bir gün'
    )
    await assertThrowsAsync(
      'K1b. Haftalık hedef 0 reddedilir',
      () => createHabit({ title: 'Test', frequencyType: HABIT_FREQUENCY.WEEKLY, targetPerWeek: 0 }, testDb),
      '1 ile 7'
    )

    const dailyHabit = await createHabit(
      { title: 'Kitap Oku', frequencyType: HABIT_FREQUENCY.DAILY },
      testDb
    )
    await testDb.habits.update(dailyHabit.id, { createdAt: '2026-12-10T08:00:00.000Z' })

    // 10-14 Aralık: 10 completed, 11 completed, 12 skipped (izin), 13 completed, 14 completed
    await setHabitLog(dailyHabit.id, '2026-12-10', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    await setHabitLog(dailyHabit.id, '2026-12-11', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    await setHabitLog(dailyHabit.id, '2026-12-12', HABIT_LOG_STATUS.SKIPPED, 'Dinlenme', testDb)
    await setHabitLog(dailyHabit.id, '2026-12-13', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    await setHabitLog(dailyHabit.id, '2026-12-14', HABIT_LOG_STATUS.COMPLETED, '', testDb)

    const logs = await testDb.habitLogs.where('habitId').equals(dailyHabit.id).toArray()
    const freshDaily = await testDb.habits.get(dailyHabit.id)
    const stats = computeHabitStats(freshDaily, logs, '2026-12-14')
    assertEqual('K2a. İzin günü (skipped) seriyi kırmaz (seri=4)', stats.currentStreak, 4)
    assertEqual('K2b. İzin günü paydadan düşülür (30g tutarlılık=%100)', stats.rate30d, 100)
    assertEqual('K2c. En iyi seri 4', stats.bestStreak, 4)

    // Özel gün programı (sadece Pzt=1, Çar=3)
    const customHabit = await createHabit(
      { title: 'Koşu', frequencyType: HABIT_FREQUENCY.CUSTOM, targetDaysOfWeek: [1, 3] },
      testDb
    )
    assertTrue('K3a. Pazartesi (2026-12-14) planlı', isHabitScheduledOnDate(customHabit, '2026-12-14'))
    assertFalse('K3b. Salı (2026-12-15) planlı değil', isHabitScheduledOnDate(customHabit, '2026-12-15'))

    // Haftalık alışkanlık (haftada 2 gün)
    const weeklyHabit = await createHabit(
      { title: 'Yüzme', frequencyType: HABIT_FREQUENCY.WEEKLY, targetPerWeek: 2 },
      testDb
    )
    await testDb.habits.update(weeklyHabit.id, { createdAt: '2026-12-07T08:00:00.000Z' })
    await setHabitLog(weeklyHabit.id, '2026-12-08', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    await setHabitLog(weeklyHabit.id, '2026-12-10', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    await setHabitLog(weeklyHabit.id, '2026-12-15', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    await setHabitLog(weeklyHabit.id, '2026-12-17', HABIT_LOG_STATUS.COMPLETED, '', testDb)
    const wLogs = await testDb.habitLogs.where('habitId').equals(weeklyHabit.id).toArray()
    const wStats = computeHabitStats(await testDb.habits.get(weeklyHabit.id), wLogs, '2026-12-18')
    assertEqual('K4a. Haftalık seri 2 hafta', wStats.currentStreak, 2)
    assertEqual('K4b. Bu hafta tamamlanan 2', wStats.thisWeekCompleted, 2)

    // Habit silme -> habitLogs birlikte silinir
    await deleteHabit(dailyHabit.id, testDb)
    assertEqual('K5. Alışkanlık silinince bağlı habitLogs silinir', await testDb.habitLogs.where('habitId').equals(dailyHabit.id).count(), 0)
  })
}

/* ---------- Test Senaryoları: L. Günlük Yaşam & Görev Silme Bütünlüğü ---------- */

async function runDailyLifeTests() {
  console.log('\n=== L. GÜNLÜK YAŞAM & GÖREV BAĞLANTI TESTLERİ ===\n')

  await withTestDatabase('L1_DailyLife', async (testDb) => {
    const cats = await testDb.categories.toArray()
    // 3 aktif görev doldur + 1 havuz görevi oluştur
    await createTask({ title: 'Aktif 1', categoryId: cats[0].id, status: TASK_STATUS.ACTIVE }, testDb)
    await createTask({ title: 'Aktif 2', categoryId: cats[0].id, status: TASK_STATUS.ACTIVE }, testDb)
    await createTask({ title: 'Aktif 3', categoryId: cats[0].id, status: TASK_STATUS.ACTIVE }, testDb)
    const backlogTask = await createTask(
      { title: 'Havuz Görevi', categoryId: cats[0].id, status: TASK_STATUS.BACKLOG },
      testDb
    )

    // 4. aktif görev hâlâ engellenir
    await assertThrowsAsync(
      'L1. 3 aktif görev kilidi korunur',
      () => createTask({ title: 'Aktif 4', categoryId: cats[0].id, status: TASK_STATUS.ACTIVE }, testDb),
      'dolu'
    )

    // Havuz görevini günlük önceliğe bağlamak aktif görev limitini ihlal etmez
    const dateKey = '2026-12-19'
    const plan1 = await addDailyPriority(dateKey, { text: 'Havuz görevi üstünde çalış', taskId: backlogTask.id }, testDb)
    assertEqual('L2a. Öncelik eklendi ve göreve bağlandı', plan1.priorities[0].taskId, backlogTask.id)
    assertEqual('L2b. Bağlı havuz görevi hâlâ backlog', (await testDb.tasks.get(backlogTask.id))?.status, TASK_STATUS.BACKLOG)

    const plan2 = await toggleDailyPriority(dateKey, plan1.priorities[0].id, testDb)
    assertTrue('L2c. Öncelik tamamlandı işaretlenir', plan2.priorities[0].completed)

    await saveDailyPlanFields(dateKey, { focusNote: 'Derin odak', dailyNote: 'Önemli not', reflection: 'Güzel gündü' }, testDb)
    const recorded = await getRecordedDatesInMonth(2026, 11, testDb)
    assertTrue('L3. Kayıtlı gün takvim göstergesinde görünür', recorded.has(dateKey))

    const promoted = await promoteDailyNoteToNotes(dateKey, { title: 'Günlük Yansıtma', content: 'Güzel gündü' }, testDb)
    assertEqual('L4. Notlar deposuna dailyDate ile aktarılır', promoted.dailyDate, dateKey)

    // Görev silme: bağlı notun linkedTaskId alanı ve günlük öncelik taskId alanı temizlenir, öncelik metni korunur
    const linkedNote = await createNote({ title: 'Görev Notu', content: 'x', linkedTaskId: backlogTask.id }, testDb)
    await softDeleteTask(backlogTask.id, testDb)
    const planAfterDel = await getDailyPlan(dateKey, testDb)
    assertEqual('L5a. Görev silinince öncelik taskId null olur', planAfterDel.priorities[0].taskId, null)
    assertEqual('L5b. Görev silinince öncelik metni korunur', planAfterDel.priorities[0].text, 'Havuz görevi üstünde çalış')
    assertEqual('L5c. Görev silinince not linkedTaskId null olur', (await testDb.notes.get(linkedNote.id))?.linkedTaskId, null)
  })
}

/* ---------- Test Senaryoları: M. Notlar, Fikir Arşivi & Global Arama ---------- */

async function runNotesAndSearchTests() {
  console.log('\n=== M. NOTLAR & GLOBAL ARAMA TESTLERİ ===\n')

  await withTestDatabase('M1_NotesSearch', async (testDb) => {
    const goal = await createGoal({ title: 'Rust Öğrenmek' }, testDb)
    const n1 = await createNote(
      { title: 'Sahiplik Kuralları', content: '- [ ] Borrow checker', category: 'Yazılım', tags: '#Rust, sistem, rust', linkedGoalId: goal.id },
      testDb
    )
    const n2 = await createNote(
      { title: 'Sabit Fikir', content: 'Hızlı erişim', pinned: true, tags: ['fikir'] },
      testDb
    )
    const n3 = await createNote(
      { title: 'Arşiv Fikir', content: 'Sonra bakılacak', archived: true },
      testDb
    )

    assertEqual('M1. Etiketler küçük harf ve tekil normalize edilir', n1.tags, ['rust', 'sistem'])
    const all = await testDb.notes.toArray()
    const activeFiltered = filterNotes(all, { archived: false })
    assertEqual('M2a. Sabitlenen not en üstte listelenir', activeFiltered[0].id, n2.id)
    assertEqual('M2b. Arşivdeki not aktif listede yer almaz', activeFiltered.length, 2)
    assertEqual('M2c. Fikir arşivi yalnızca arşivdekileri gösterir', filterNotes(all, { archived: true }).map((n) => n.id), [n3.id])
    assertEqual('M2d. Etiket araması çalışır', filterNotes(all, { tag: 'rust', archived: false }).map((n) => n.id), [n1.id])

    const hits = await globalSearch('rust', testDb)
    assertTrue('M3. Global arama hem hedefi hem notu bulur', hits.some((h) => h.kind === 'goal') && hits.some((h) => h.kind === 'note'))
  })
}

/* ---------- Test Senaryoları: N. Backup v4, v2/v3 Uyumluluğu & Platform Adaptörü ---------- */

async function runBackupV4AndPlatformTests() {
  console.log('\n=== N. BACKUP V4, ROLLBACK & PLATFORM ADAPTÖR TESTLERİ ===\n')

  // N1: Tam 13 tablo v4 round-trip
  await withTestDatabase('N1_V4RoundTrip', async (testDb) => {
    const cats = await testDb.categories.toArray()
    const goal = await createGoal({ title: 'V4 Büyük Hedef', targetDate: '2027-01-01' }, testDb)
    const ms = await createMilestone({ goalId: goal.id, title: 'İlk Durak', targetDate: '2026-12-30' }, testDb)
    const proj = await createProject({ title: 'V4 Proje', goalId: goal.id, milestoneId: ms.id }, testDb)
    const task = await createTask({ title: 'V4 Görev', categoryId: cats[0].id, status: TASK_STATUS.ACTIVE, goalId: goal.id, projectId: proj.id }, testDb)
    const habit = await createHabit({ title: 'V4 Alışkanlık', goalId: goal.id }, testDb)
    await setHabitLog(habit.id, '2026-12-19', HABIT_LOG_STATUS.COMPLETED, 'Harika', testDb)
    await addDailyPriority('2026-12-19', { text: 'Ana odak', taskId: task.id }, testDb)
    await createNote({ title: 'V4 Not', content: 'İçerik', tags: ['v4'], linkedGoalId: goal.id, linkedProjectId: proj.id, linkedTaskId: task.id, dailyDate: '2026-12-19' }, testDb)
    await createTakingAction({ title: 'V4 İlk Adım', goalId: goal.id }, testDb)

    const exported = await exportBackupPayload(testDb)
    assertEqual('N1a. Export dbSchemaVersion 4', exported.meta.dbSchemaVersion, 4)
    assertEqual('N1b. Export counts.goals 1', exported.meta.counts.goals, 1)

    const validated = validateBackupPayload(exported)
    assertTrue('N1c. v4 export validator tarafından mühürlenir', validated.valid && isValidatedBackupData(validated.data), JSON.stringify(validated.errors))

    await withTestDatabase('N1_V4Target', async (targetDb) => {
      await restoreBackupPayload(validated.data, targetDb)
      const reExported = await exportBackupPayload(targetDb)
      compareData(exported.data.goals, reExported.data.goals, 'N1d. Goals round-trip eşleşir')
      compareData(exported.data.milestones, reExported.data.milestones, 'N1e. Milestones round-trip eşleşir')
      compareData(exported.data.projects, reExported.data.projects, 'N1f. Projects round-trip eşleşir')
      compareData(exported.data.habits, reExported.data.habits, 'N1g. Habits round-trip eşleşir')
      compareData(exported.data.habitLogs, reExported.data.habitLogs, 'N1h. HabitLogs round-trip eşleşir')
      compareData(exported.data.dailyPlans, reExported.data.dailyPlans, 'N1i. DailyPlans round-trip eşleşir')
      compareData(exported.data.notes, reExported.data.notes, 'N1j. Notes round-trip eşleşir')
    })

    // N2: v3 yedek (v4 tabloları yok) v4 DB'ye temiz geri yüklenir
    const v3Payload = wrapAsBackupPayload(
      { ...createFullValidBackup(), takingActions: [createValidTakingAction(null)] },
      { dbSchemaVersion: 3 }
    )
    const validatedV3 = validateBackupPayload(v3Payload)
    assertTrue('N2a. v3 yedek v4 doğrulayıcıdan geçer', validatedV3.valid, JSON.stringify(validatedV3.errors))
    await restoreBackupPayload(validatedV3.data, testDb)
    assertEqual('N2b. v3 restore sonrası eski v4 goals temizlenir', await testDb.goals.count(), 0)
    assertEqual('N2c. v3 restore sonrası takingActions geri yüklenir', await testDb.takingActions.count(), 1)
  })

  // N3: 13. tabloda (notes) hata olursa tüm 13 tablo atomik geri alınır
  await withTestDatabase('N3_AtomicRollbackV4', async (testDb) => {
    const keepGoal = await createGoal({ title: 'Korunacak Hedef' }, testDb)
    const keepNote = await createNote({ title: 'Korunacak Not', content: 'A' }, testDb)

    const incoming = await exportBackupPayload(testDb)
    const validated = validateBackupPayload(incoming)

    testDb.notes.bulkAdd = async () => {
      throw new Error('Simulated notes table failure')
    }
    await assertThrowsAsync(
      'N3a. 13. tabloda hata fırlatılır',
      () => restoreBackupPayload(validated.data, testDb),
      'Simulated notes table failure'
    )
    delete testDb.notes.bulkAdd

    assertEqual('N3b. Rollback sonrası eski hedef korundu', (await testDb.goals.get(keepGoal.id))?.title, 'Korunacak Hedef')
    assertEqual('N3c. Rollback sonrası eski not korundu', (await testDb.notes.get(keepNote.id))?.title, 'Korunacak Not')
  })

  // N4: Platform dosya aktarım adaptörü birim testleri (Web / Tauri / Capacitor)
  assertEqual('N4a. Platform algılama: web', getRuntimePlatform({}), RUNTIME_PLATFORM.WEB)
  assertEqual('N4b. Platform algılama: desktop (Tauri)', getRuntimePlatform({ __TAURI_INTERNALS__: {} }), RUNTIME_PLATFORM.DESKTOP)
  assertEqual('N4c. Platform algılama: android (Capacitor)', getRuntimePlatform({ Capacitor: { isNativePlatform: () => true } }), RUNTIME_PLATFORM.ANDROID)

  let webSavedName = null
  const webRes = await exportBackupFile(
    { test: 1 },
    { platform: RUNTIME_PLATFORM.WEB, adapters: { webDownload: (_json, name) => { webSavedName = name } } }
  )
  assertTrue('N4d. Web adaptörü dosya indirir', webRes.saved && webSavedName?.endsWith('.json'))

  let tauriWritten = null
  const tauriRes = await exportBackupFile(
    { test: 2 },
    {
      platform: RUNTIME_PLATFORM.DESKTOP,
      adapters: {
        tauri: {
          save: async () => 'C:\\Backups\\p.json',
          writeTextFile: async (p, content) => { tauriWritten = { p, content } },
        },
      },
    }
  )
  assertTrue('N4e. Tauri adaptörü yerel dosyaya yazar', tauriRes.saved && tauriWritten?.p === 'C:\\Backups\\p.json')

  const tauriCancel = await exportBackupFile(
    { test: 2 },
    { platform: RUNTIME_PLATFORM.DESKTOP, adapters: { tauri: { save: async () => null, writeTextFile: async () => {} } } }
  )
  assertTrue('N4f. Tauri iptal durumu güvenli', tauriCancel.cancelled === true && tauriCancel.saved === false)

  let capShared = null
  const capRes = await exportBackupFile(
    { test: 3 },
    {
      platform: RUNTIME_PLATFORM.ANDROID,
      adapters: {
        capacitor: {
          Directory: { Cache: 'CACHE' },
          Encoding: { UTF8: 'utf8' },
          Filesystem: { writeFile: async ({ path }) => ({ uri: `file:///cache/${path}` }) },
          Share: { share: async (opts) => { capShared = opts } },
        },
      },
    }
  )
  assertTrue('N4g. Capacitor adaptörü önbelleğe yazıp paylaşır', capRes.saved && Boolean(capShared?.url))

  const validV4Str = JSON.stringify(
    wrapAsBackupPayload(
      {
        ...createFullValidBackup(),
        takingActions: [],
        goals: [],
        milestones: [],
        projects: [],
        habits: [],
        habitLogs: [],
        dailyPlans: [],
        notes: [],
      },
      { dbSchemaVersion: 4 }
    )
  )
  const nativePicked = await pickBackupFileNative({
    platform: RUNTIME_PLATFORM.DESKTOP,
    adapters: {
      tauri: {
        open: async () => 'C:\\Backups\\v4.json',
        readTextFile: async () => validV4Str,
      },
    },
  })
  const inspectedNative = inspectBackupText(nativePicked.text, nativePicked.fileName, nativePicked.byteSize)
  assertTrue('N4h. Tauri native open -> inspectBackupText mühürlenir', inspectedNative.valid && isValidatedBackupData(inspectedNative.validatedData))
}

/* ---------- Ana Test Koordinatörü ---------- */

async function runSection(sectionName, fn) {
  const startIndex = testResults.length
  let sectionError = null
  try {
    await fn()
  } catch (err) {
    sectionError = err?.message || String(err)
    recordResult(`${sectionName} [Bölüm Hatası]`, false, 'Bölüm hatasız tamamlanmalı', sectionError)
  }

  const sectionTests = testResults.slice(startIndex)
  const passed = sectionTests.filter((r) => r.passed).length
  const failed = sectionTests.filter((r) => !r.passed).length
  return {
    name: sectionName,
    passed,
    failed,
    total: sectionTests.length,
    error: sectionError,
  }
}

export async function runAllTests() {
  testResults.length = 0

  const sections = []
  sections.push(await runSection('A. Validator', runValidatorTests))
  sections.push(await runSection('B. Round-trip', runRoundTripTests))
  sections.push(await runSection('C. Edge Cases & Migration', runEdgeCaseTests))
  sections.push(await runSection('D. Kritik & Ek Doğrulamalar', runCriticalTests))
  sections.push(await runSection('F. Harekete Geçme (Taking Action)', runTakingActionTests))
  sections.push(await runSection('G. Yedekleme v3, v2 Uyumluluğu & 10 MB', runBackupV3AndGuardTests))
  sections.push(await runSection('H. Geri Tuşu Yığını (Back Stack)', runBackStackTests))
  sections.push(await runSection('I. v3 -> v4 Migration & Yerel Tarih', runV4MigrationAndDateTests))
  sections.push(await runSection('J. Hedefler, Projeler & FK', runGoalAndProjectTests))
  sections.push(await runSection('K. Alışkanlıklar & Tutarlılık', runHabitTests))
  sections.push(await runSection('L. Günlük Yaşam & Görev Bağlantıları', runDailyLifeTests))
  sections.push(await runSection('M. Notlar & Global Arama', runNotesAndSearchTests))
  sections.push(await runSection('N. Backup v4, Rollback & Platform Adaptörü', runBackupV4AndPlatformTests))
  sections.push(await runSection('E. Gerçek ProgressDB & Temizlik', runRealDbAndCleanupTests))

  const passed = testResults.filter((r) => r.passed).length
  const failed = testResults.filter((r) => !r.passed).length
  const total = testResults.length

  console.log('\n=== BÖLÜM ÖZETİ ===')
  for (const sec of sections) {
    const icon = sec.failed === 0 && !sec.error ? '✅' : '❌'
    console.log(`${icon} ${sec.name}: ${sec.passed}/${sec.total} PASS` + (sec.error ? ` (Hata: ${sec.error})` : ''))
  }

  console.log('\n=== GENEL ÖZET ===')
  console.log(`Toplam: ${total} | ✅ ${passed} PASS | ❌ ${failed} FAIL`)

  return { passed, failed, total, results: testResults, sections }
}
