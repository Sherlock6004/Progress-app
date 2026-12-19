// src/utils/phase5aTestRunner.js

import Dexie from 'dexie'
import { validateBackupPayload, isValidatedBackupData } from './backupValidator.js'
import { exportBackupPayload, inspectBackupFile, restoreBackupPayload } from '../services/backupService.js'
import {
  createUniqueTestDbName,
  createV1TestDatabase,
  createTestDatabase,
  cleanupTestDatabase,
  withTestDatabase,
  listRemainingTestDatabases,
} from './testDatabase.js'
import { nowISO, withMeta, SYSTEM_CATEGORY_KEYS } from '../db/database.js'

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

function wrapAsBackupPayload(data, metaOverrides = {}) {
  return {
    meta: {
      app: 'PROGRESS',
      backupFormatVersion: 1,
      dbSchemaVersion: 2,
      exportedAt: new Date().toISOString(),
      counts: {
        categories: data.categories?.length ?? 0,
        tasks: data.tasks?.length ?? 0,
        subtasks: data.subtasks?.length ?? 0,
        progressLogs: data.progressLogs?.length ?? 0,
        activityLogs: data.activityLogs?.length ?? 0,
      },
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
    'D4d. Gelecek dbSchemaVersion (3) reddedilir',
    validateBackupPayload(wrapAsBackupPayload(emptyValidData, { dbSchemaVersion: 3 })),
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
