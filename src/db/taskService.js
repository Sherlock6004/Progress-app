// Servis katmanı: arayüz (React bileşenleri) veritabanına YALNIZCA buradan erişir.
// Kurallar burada tek yerde toplanır: 3 aktif görev kilidi, soft delete,
// revision/updatedAt güncelleme, ana görev yüzdesinin otomatik hesaplanması.

import { db, newId, nowISO, SYSTEM_CATEGORY_KEYS, withMeta } from './database.js'
import { localDateKey } from '../utils/dateUtils.js'
import {
  calculateTaskProgress,
  isValidWeight,
  MIN_WEIGHT,
  MAX_WEIGHT,
} from '../utils/progressCalc.js'

/* ---------- Sabitler ---------- */

export const MAX_ACTIVE_TASKS = 3
export const TITLE_MAX = 120
export const CATEGORY_NAME_MAX = 40

export const TASK_STATUS = Object.freeze({
  ACTIVE: 'active',
  BACKLOG: 'backlog',
  ARCHIVED: 'archived',
})
const ALL_STATUSES = Object.values(TASK_STATUS)

// Dersler ayrı bir tabloda değil, tasks tablosunda type: 'course' olarak tutulur.
export const TASK_TYPE = Object.freeze({
  STANDARD: 'standard',
  COURSE: 'course',
})
const ALL_TYPES = Object.values(TASK_TYPE)

export const ERROR_CODES = Object.freeze({
  ACTIVE_LIMIT: 'ACTIVE_LIMIT',
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
  INVALID_STATE: 'INVALID_STATE',
  SYSTEM_CATEGORY_MISSING: 'SYSTEM_CATEGORY_MISSING',
})

// Arayüzün yakalayıp kullanıcıya gösterebileceği, Türkçe mesajlı hata türü.
export class TaskServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'TaskServiceError'
    this.code = code
  }
}

const fail = (code, message) => new TaskServiceError(code, message)
const HEX_COLOR = /^#[0-9a-f]{6}$/i

/* ---------- İç yardımcılar ---------- */

// Güncellenen kayıt için ortak alanlar: updatedAt yenilenir, revision 1 artar.
function bump(record, changes) {
  return {
    ...changes,
    updatedAt: nowISO(),
    revision: (record.revision ?? 0) + 1,
  }
}

function cleanText(value, max, emptyMessage, longMessage) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw fail(ERROR_CODES.INVALID_INPUT, emptyMessage)
  if (text.length > max) throw fail(ERROR_CODES.INVALID_INPUT, longMessage)
  return text
}

const cleanTitle = (value) =>
  cleanText(
    value,
    TITLE_MAX,
    'Başlık boş olamaz.',
    `Başlık en fazla ${TITLE_MAX} karakter olabilir.`
  )

function parseWeight(value) {
  if (!isValidWeight(value)) {
    throw fail(
      ERROR_CODES.INVALID_INPUT,
      `Ağırlık ${MIN_WEIGHT} ile ${MAX_WEIGHT} arasında olmalı. 0 veya negatif değer girilemez.`
    )
  }
  return Math.round(Number(value) * 100) / 100
}

function parseProgress(value) {
  const n = Number(value)
  if (value === '' || value === null || !Number.isFinite(n) || n < 0 || n > 100) {
    throw fail(ERROR_CODES.INVALID_INPUT, 'İlerleme 0 ile 100 arasında olmalı.')
  }
  return Math.round(n)
}

async function getLiveTask(taskId) {
  const task = await db.tasks.get(taskId)
  if (!task || task.isDeleted) {
    throw fail(ERROR_CODES.NOT_FOUND, 'Görev bulunamadı.')
  }
  return task
}

async function getLiveSubtask(subtaskId) {
  const subtask = await db.subtasks.get(subtaskId)
  if (!subtask || subtask.isDeleted) {
    throw fail(ERROR_CODES.NOT_FOUND, 'Alt görev bulunamadı.')
  }
  return subtask
}

// Arşivdeki görev salt okunurdur: önce havuza alınmalı ya da aktifleştirilmeli.
function assertEditable(task) {
  if (task.status === TASK_STATUS.ARCHIVED) {
    throw fail(
      ERROR_CODES.INVALID_STATE,
      'Arşivdeki görevin alt görevleri değiştirilemez. Önce görevi havuza al veya aktifleştir.'
    )
  }
}

// Sistem kategorisini değişmez systemKey'inden bulur; bulamazsa null döner.
// (Ada bakılmaz, yedek/yaklaşık eşleşme yoktur: yanlış kategoriye bağlamaktansa bulunamasın.)
function lookupSystemCategory(categories, systemKey) {
  return (
    categories.find((c) => !c.isDeleted && c.isSystem === true && c.systemKey === systemKey) ??
    null
  )
}

// Yazma işlemleri için: Üniversite kategorisi yoksa açık bir hata fırlatır.
function findUniversityCategory(categories) {
  const category = lookupSystemCategory(categories, SYSTEM_CATEGORY_KEYS.UNIVERSITY)
  if (!category) {
    throw fail(ERROR_CODES.SYSTEM_CATEGORY_MISSING, 'Üniversite sistem kategorisi bulunamadı.')
  }
  return category
}

// Alt görevleri tek sorguda çekip görevlere bağlar (liste ekranları için).
async function attachSubtasks(tasks) {
  const ids = tasks.map((t) => t.id)
  const subtasks = await db.subtasks
    .where('taskId')
    .anyOf(ids)
    .filter((s) => !s.isDeleted)
    .toArray()

  const byTask = new Map()
  for (const s of subtasks) {
    if (!byTask.has(s.taskId)) byTask.set(s.taskId, [])
    byTask.get(s.taskId).push(s)
  }

  return tasks.map((task) => ({
    ...task,
    subtasks: (byTask.get(task.id) ?? []).sort((a, b) => a.order - b.order),
  }))
}

// Aktif görev sayısı: status === 'active' VE isDeleted === false.
// (isDeleted bir boolean olduğu için IndexedDB'de indekslenmez; JS tarafında süzüyoruz.)
async function countActiveTasks(excludeTaskId = null) {
  return db.tasks
    .where('status')
    .equals(TASK_STATUS.ACTIVE)
    .filter((task) => !task.isDeleted && task.id !== excludeTaskId)
    .count()
}

async function assertActiveSlotFree(excludeTaskId = null) {
  const activeCount = await countActiveTasks(excludeTaskId)
  if (activeCount >= MAX_ACTIVE_TASKS) {
    throw fail(
      ERROR_CODES.ACTIVE_LIMIT,
      `${MAX_ACTIVE_TASKS} aktif görev slotunun hepsi dolu. Devam etmek için mevcut aktif görevlerden birini "Beklemeye Al" veya "Arşivle".`
    )
  }
}

// Alt görevlerden ana görevin yüzdesini yeniden hesaplar ve tek bir güncellemede
// (tek revision artışıyla) yazar. `extra`, aynı güncellemeye eklenecek başka alanlardır.
// `task` aynı transaction içinde okunmuş güncel kayıt olmalıdır.
async function recalcTaskProgress(task, extra = {}) {
  const subtasks = await db.subtasks
    .where('taskId')
    .equals(task.id)
    .filter((s) => !s.isDeleted)
    .toArray()

  const useCustomWeights = extra.useCustomWeights ?? task.useCustomWeights
  const progress = calculateTaskProgress(subtasks, useCustomWeights)

  const changes = { ...extra }
  if (progress !== task.progress) {
    changes.progress = progress
    // Yüzde gerçekten değiştiyse geçmişe bir satır düşer (Faz 4 grafikleri bunu okuyacak).
    // Görev güncellemesiyle aynı transaction içinde olduğu için ikisi birlikte yazılır
    // ya da ikisi birlikte geri alınır.
    await db.progressLogs.add({
      id: newId(),
      taskId: task.id,
      categoryId: task.categoryId,
      previousProgress: task.progress,
      newProgress: progress,
      recordedAt: nowISO(),
    })
  }

  if (Object.keys(changes).length > 0) {
    await db.tasks.update(task.id, bump(task, changes))
  }
  return { progress, changed: progress !== task.progress }
}

// Günlük aktivite sayacı: bugünün (yerel gün) satırına +1 ekler, satır yoksa oluşturur.
// Yalnızca anlamlı eylemlerde çağrılır (görev oluşturma, alt görev ekleme, gerçekten
// değişen ilerleme güncellemesi, tamamlama). Çağıran işlemle AYNI transaction içinde
// çalışmalıdır: işlem geri alınırsa sayaç da geri alınır, böylece mükerrer/hayalet kayıt oluşmaz.
async function recordActivity() {
  const date = localDateKey(new Date())
  const existing = await db.activityLogs.get(date)
  if (existing) {
    await db.activityLogs.update(date, {
      actionCount: existing.actionCount + 1,
      updatedAt: nowISO(),
    })
  } else {
    await db.activityLogs.add({ date, actionCount: 1, updatedAt: nowISO() })
  }
}

// Yüzdeyi yeniden hesaplar ve ana görevin yüzdesi GERÇEKTEN değiştiyse aynı transaction
// içinde TEK bir aktivite sayar (progressLogs satırı ile aktivite sayacı birlikte yazılır
// ya da birlikte geri alınır). Yüzde değişmediyse aktivite yazılmaz.
//
// Yalnızca kendi başına aktivite saymayan işlemler bunu kullanır: updateSubtask,
// softDeleteSubtask, setTaskWeightMode. addSubtask ve setSubtaskProgress eylemlerini
// zaten kendileri saydığı için recalcTaskProgress'i doğrudan çağırır; böylece aynı kullanıcı
// işlemi iki kez sayılmaz.
async function recalcAndCountProgressChange(task, extra = {}) {
  const { changed } = await recalcTaskProgress(task, extra)
  if (changed) await recordActivity()
}

/* ---------- OKUMA (useLiveQuery ile kullanılır) ---------- */

export async function getCategories() {
  const all = await db.categories.toArray()
  return all
    .filter((c) => !c.isDeleted)
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
}

export async function getActiveTaskCount() {
  return countActiveTasks()
}

// Verilen statüdeki görevleri (standart + ders) alt görevleriyle birlikte döndürür.
export async function getTasksWithSubtasks(status) {
  const tasks = await db.tasks
    .where('status')
    .equals(status)
    .filter((t) => !t.isDeleted)
    .toArray()

  const result = await attachSubtasks(tasks)

  // Aktif: eskiden yeniye (slot sırası sabit kalsın). Diğerleri: yeniden eskiye.
  if (status === TASK_STATUS.ACTIVE) {
    result.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  } else if (status === TASK_STATUS.ARCHIVED) {
    result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  } else {
    result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  return result
}

// Üniversite sayfası: type === 'course' olan, silinmemiş tüm dersler (her statüden),
// konularıyla birlikte. Sıra: aktif -> havuz -> arşiv, kendi içinde alfabetik.
export async function getCourses() {
  const courses = await db.tasks
    .where('type')
    .equals(TASK_TYPE.COURSE)
    .filter((t) => !t.isDeleted)
    .toArray()

  const rank = { [TASK_STATUS.ACTIVE]: 0, [TASK_STATUS.BACKLOG]: 1, [TASK_STATUS.ARCHIVED]: 2 }
  const result = await attachSubtasks(courses)
  result.sort(
    (a, b) =>
      (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.title.localeCompare(b.title, 'tr')
  )
  return result
}

// Arayüz için: kategori yoksa null döner (hata fırlatmaz). Canlı sorgunun (useLiveQuery)
// içinde fırlayan bir hata sayfanın çizimini çökerteceği için, "yok" durumunu arayüz
// kendisi gösterir; asıl koruma createTask içindeki findUniversityCategory'dedir.
export async function getUniversityCategory() {
  return lookupSystemCategory(await db.categories.toArray(), SYSTEM_CATEGORY_KEYS.UNIVERSITY)
}

/* ---------- KATEGORİ ---------- */

export async function createCategory({ name, color }) {
  const cleanName = cleanText(
    name,
    CATEGORY_NAME_MAX,
    'Kategori adı boş olamaz.',
    `Kategori adı en fazla ${CATEGORY_NAME_MAX} karakter olabilir.`
  )
  if (typeof color !== 'string' || !HEX_COLOR.test(color)) {
    throw fail(ERROR_CODES.INVALID_INPUT, 'Geçerli bir renk seç.')
  }

  return db.transaction('rw', db.categories, async () => {
    const lower = cleanName.toLocaleLowerCase('tr')
    const existing = await db.categories.toArray()
    if (existing.some((c) => !c.isDeleted && c.name.toLocaleLowerCase('tr') === lower)) {
      throw fail(ERROR_CODES.INVALID_INPUT, 'Bu isimde bir kategori zaten var.')
    }

    const category = withMeta({
      name: cleanName,
      color: color.toLowerCase(),
      isSystem: false,
    })
    await db.categories.add(category)
    return category
  })
}

/* ---------- GÖREV ---------- */

export async function createTask(
  {
    title,
    categoryId,
    status = TASK_STATUS.BACKLOG,
    useCustomWeights = false,
    type = TASK_TYPE.STANDARD,
    goalId = null,
    projectId = null,
  },
  targetDb = null
) {
  if (!ALL_TYPES.includes(type)) {
    throw fail(ERROR_CODES.INVALID_INPUT, 'Geçersiz görev türü.')
  }
  if (status !== TASK_STATUS.ACTIVE && status !== TASK_STATUS.BACKLOG) {
    throw fail(ERROR_CODES.INVALID_INPUT, 'Yeni görev "aktif" veya "bekleme havuzu" olarak başlayabilir.')
  }
  const cleanedTitle = cleanTitle(title)
  const database = targetDb ?? db

  // Kontrol ve ekleme AYNI transaction'da: iki işlem aynı anda gelse bile
  // sıraya girerler, 4. aktif görev araya kaçamaz.
  return database.transaction(
    'rw',
    [database.tasks, database.categories, database.activityLogs, database.goals, database.projects],
    async () => {
      let finalCategoryId = categoryId

      if (type === TASK_TYPE.COURSE) {
        // Dersler her zaman Üniversite sistem kategorisine bağlanır. categoryId verilmezse
        // otomatik bulunur; başka bir kategori verilirse reddedilir. Kategori yoksa
        // (silinmiş/bozuk veri) fallback yapılmaz, açık bir hata fırlar.
        const university = findUniversityCategory(await database.categories.toArray())
        if (categoryId && categoryId !== university.id) {
          throw fail(ERROR_CODES.INVALID_INPUT, 'Dersler "Üniversite" kategorisinde oluşturulmalı.')
        }
        finalCategoryId = university.id
      } else {
        const category = await database.categories.get(categoryId)
        if (!category || category.isDeleted) {
          throw fail(ERROR_CODES.INVALID_INPUT, 'Geçerli bir kategori seç.')
        }
      }

      let finalGoalId = goalId || null
      const finalProjectId = projectId || null
      if (finalProjectId) {
        const proj = await database.projects.get(finalProjectId)
        if (!proj) throw fail(ERROR_CODES.INVALID_INPUT, 'Seçilen proje bulunamadı.')
        if (!finalGoalId && proj.goalId) finalGoalId = proj.goalId
      }
      if (finalGoalId) {
        const goal = await database.goals.get(finalGoalId)
        if (!goal) throw fail(ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
      }

      if (status === TASK_STATUS.ACTIVE) {
        const activeCount = await database.tasks
          .where('status')
          .equals(TASK_STATUS.ACTIVE)
          .filter((t) => !t.isDeleted)
          .count()
        if (activeCount >= MAX_ACTIVE_TASKS) {
          throw fail(
            ERROR_CODES.ACTIVE_LIMIT,
            `${MAX_ACTIVE_TASKS} aktif görev slotunun hepsi dolu. Devam etmek için mevcut aktif görevlerden birini "Beklemeye Al" veya "Arşivle".`
          )
        }
      }

      const task = withMeta({
        categoryId: finalCategoryId,
        goalId: finalGoalId,
        projectId: finalProjectId,
        title: cleanedTitle,
        type,
        status,
        progress: 0,
        useCustomWeights: useCustomWeights === true,
        createdAt: nowISO(),
        completedAt: null,
      })
      await database.tasks.add(task)
      const date = localDateKey(new Date())
      const existingAct = await database.activityLogs.get(date)
      if (existingAct) {
        await database.activityLogs.update(date, {
          actionCount: existingAct.actionCount + 1,
          updatedAt: nowISO(),
        })
      } else {
        await database.activityLogs.add({ date, actionCount: 1, updatedAt: nowISO() })
      }
      return task
    }
  )
}

export async function updateTaskLinks(taskId, { goalId, projectId } = {}, targetDb = null) {
  const database = targetDb ?? db
  return database.transaction('rw', [database.tasks, database.goals, database.projects], async () => {
    const task = await database.tasks.get(taskId)
    if (!task || task.isDeleted) throw fail(ERROR_CODES.NOT_FOUND, 'Görev bulunamadı.')

    let nextGoalId = goalId !== undefined ? goalId || null : task.goalId ?? null
    const nextProjectId = projectId !== undefined ? projectId || null : task.projectId ?? null

    if (nextProjectId) {
      const proj = await database.projects.get(nextProjectId)
      if (!proj) throw fail(ERROR_CODES.INVALID_INPUT, 'Seçilen proje bulunamadı.')
      if (goalId === undefined && !nextGoalId && proj.goalId) nextGoalId = proj.goalId
    }
    if (nextGoalId) {
      const goal = await database.goals.get(nextGoalId)
      if (!goal) throw fail(ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
    }

    await database.tasks.update(
      task.id,
      bump(task, { goalId: nextGoalId, projectId: nextProjectId })
    )
    return database.tasks.get(task.id)
  })
}

export async function changeTaskStatus(taskId, newStatus) {
  if (!ALL_STATUSES.includes(newStatus)) {
    throw fail(ERROR_CODES.INVALID_INPUT, 'Geçersiz görev durumu.')
  }

  return db.transaction('rw', db.tasks, db.activityLogs, async () => {
    const task = await getLiveTask(taskId)
    if (task.status === newStatus) return task

    // 3 slot doluysa otomatik bir şey yapılmaz; işlem durur ve hata fırlatılır.
    if (newStatus === TASK_STATUS.ACTIVE) await assertActiveSlotFree(task.id)

    // Arşivleme ≠ tamamlama: completedAt yalnızca görev gerçekten %100 iken yazılır.
    // Arşivden çıkarken (havuza ya da aktife) sıfırlanır.
    const completedAt =
      newStatus === TASK_STATUS.ARCHIVED && task.progress >= 100 ? nowISO() : null

    await db.tasks.update(task.id, bump(task, { status: newStatus, completedAt }))
    // Yalnızca gerçek TAMAMLAMA aktivite sayılır; havuza alma/aktifleştirme/tamamlanmadan
    // arşivleme düzenleme işidir, üretkenlik sayılmaz.
    if (completedAt) await recordActivity()
    return db.tasks.get(task.id)
  })
}

export async function setTaskWeightMode(taskId, useCustomWeights) {
  return db.transaction('rw', db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const task = await getLiveTask(taskId)
    assertEditable(task)
    await recalcAndCountProgressChange(task, { useCustomWeights: useCustomWeights === true })
  })
}

// Görev silinince bağlı tüm alt görevler soft delete olur; bağlı notların linkedTaskId
// alanı ve günlük önceliklerdeki taskId referansları güvenle temizlenir (öncelik metni korunur).
export async function softDeleteTask(taskId, targetDb = null) {
  const database = targetDb ?? db
  return database.transaction(
    'rw',
    [
      database.tasks,
      database.subtasks,
      database.progressLogs,
      database.activityLogs,
      database.notes,
      database.dailyPlans,
    ],
    async () => {
      const task = await database.tasks.get(taskId)
      if (!task || task.isDeleted) {
        throw fail(ERROR_CODES.NOT_FOUND, 'Görev bulunamadı.')
      }

      const subtasks = await database.subtasks
        .where('taskId')
        .equals(task.id)
        .filter((s) => !s.isDeleted)
        .toArray()
      for (const subtask of subtasks) {
        await database.subtasks.update(subtask.id, bump(subtask, { isDeleted: true }))
      }

      const now = nowISO()
      const linkedNotes = await database.notes.where('linkedTaskId').equals(task.id).toArray()
      for (const note of linkedNotes) {
        await database.notes.update(note.id, { linkedTaskId: null, updatedAt: now })
      }

      const plans = await database.dailyPlans.toArray()
      for (const plan of plans) {
        if (!Array.isArray(plan.priorities)) continue
        const hasRef = plan.priorities.some((p) => p.taskId === task.id)
        if (hasRef) {
          await database.dailyPlans.update(plan.date, {
            priorities: plan.priorities.map((p) =>
              p.taskId === task.id ? { ...p, taskId: null } : p
            ),
            updatedAt: now,
          })
        }
      }

      await database.tasks.update(task.id, bump(task, { isDeleted: true }))
    }
  )
}

/* ---------- ALT GÖREV ---------- */

export async function addSubtask(taskId, { title, weight = 1 }) {
  const cleanedTitle = cleanTitle(title)
  const cleanedWeight = parseWeight(weight)

  return db.transaction('rw', db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const task = await getLiveTask(taskId)
    assertEditable(task)

    const siblings = await db.subtasks
      .where('taskId')
      .equals(task.id)
      .filter((s) => !s.isDeleted)
      .toArray()
    const nextOrder = siblings.reduce((max, s) => Math.max(max, s.order), -1) + 1

    const subtask = withMeta({
      taskId: task.id,
      title: cleanedTitle,
      progress: 0,
      weight: cleanedWeight,
      order: nextOrder,
    })
    await db.subtasks.add(subtask)
    await recalcTaskProgress(task)
    await recordActivity()
    return subtask
  })
}

// Başlık ve/veya ağırlık günceller. Verilmeyen alan değişmez.
export async function updateSubtask(subtaskId, { title, weight } = {}) {
  const changes = {}
  if (title !== undefined) changes.title = cleanTitle(title)
  if (weight !== undefined) changes.weight = parseWeight(weight)
  if (Object.keys(changes).length === 0) return

  return db.transaction('rw', db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const subtask = await getLiveSubtask(subtaskId)
    const task = await getLiveTask(subtask.taskId)
    assertEditable(task)

    await db.subtasks.update(subtask.id, bump(subtask, changes))
    // Başlık değişirse ya da eşit modda ağırlık değişirse yüzde değişmez -> aktivite yok.
    await recalcAndCountProgressChange(task)
  })
}

export async function setSubtaskProgress(subtaskId, progress) {
  const value = parseProgress(progress)

  return db.transaction('rw', db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const subtask = await getLiveSubtask(subtaskId)
    const task = await getLiveTask(subtask.taskId)
    assertEditable(task)

    if (subtask.progress !== value) {
      await db.subtasks.update(subtask.id, bump(subtask, { progress: value }))
      // Değer gerçekten değiştiyse sayılır; aynı değeri tekrar göndermek aktivite üretmez.
      await recordActivity()
    }
    await recalcTaskProgress(task)
  })
}

export async function softDeleteSubtask(subtaskId) {
  return db.transaction('rw', db.tasks, db.subtasks, db.progressLogs, db.activityLogs, async () => {
    const subtask = await getLiveSubtask(subtaskId)
    const task = await getLiveTask(subtask.taskId)
    assertEditable(task)

    await db.subtasks.update(subtask.id, bump(subtask, { isDeleted: true }))
    await recalcAndCountProgressChange(task)
  })
}
