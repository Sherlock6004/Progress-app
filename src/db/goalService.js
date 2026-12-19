// src/db/goalService.js
// Hedefler (goals), Kilometre Taşları (milestones) ve Projeler (projects) servis katmanı.
// Tüm silme işlemleri güvenli referans bütünlüğü kurallarına uyar:
// ilgisiz görevler, alışkanlıklar veya notlar ASLA sessizce silinmez; bağları temizlenir (null).

import { db, newId, nowISO } from './database.js'
import { isValidCalendarDateKey } from '../utils/dateUtils.js'
import { normalizeProgress } from '../utils/progressCalc.js'

export const GOAL_TITLE_MAX = 120
export const GOAL_DESC_MAX = 2000
export const GOAL_CATEGORY_MAX = 40

export const GOAL_HORIZON = Object.freeze({
  SHORT: 'short',
  MEDIUM: 'medium',
  LONG: 'long',
})
export const ALL_GOAL_HORIZONS = Object.freeze(Object.values(GOAL_HORIZON))

export const GOAL_HORIZON_LABELS = Object.freeze({
  [GOAL_HORIZON.SHORT]: 'Kısa Vade',
  [GOAL_HORIZON.MEDIUM]: 'Orta Vade',
  [GOAL_HORIZON.LONG]: 'Uzun Vade',
})

export const GOAL_STATUS = Object.freeze({
  ACTIVE: 'active',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  ARCHIVED: 'archived',
})
export const ALL_GOAL_STATUSES = Object.freeze(Object.values(GOAL_STATUS))

export const GOAL_STATUS_LABELS = Object.freeze({
  [GOAL_STATUS.ACTIVE]: 'Aktif',
  [GOAL_STATUS.PAUSED]: 'Duraklatıldı',
  [GOAL_STATUS.COMPLETED]: 'Tamamlandı',
  [GOAL_STATUS.ARCHIVED]: 'Arşiv',
})

export const MILESTONE_STATUS = Object.freeze({
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
})
export const ALL_MILESTONE_STATUSES = Object.freeze(Object.values(MILESTONE_STATUS))

export const PROJECT_STATUS = Object.freeze({
  ACTIVE: 'active',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  ARCHIVED: 'archived',
})
export const ALL_PROJECT_STATUSES = Object.freeze(Object.values(PROJECT_STATUS))

export const GOAL_ERROR_CODES = Object.freeze({
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
  CYCLE_DETECTED: 'CYCLE_DETECTED',
})

export class GoalServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'GoalServiceError'
    this.code = code
  }
}

const fail = (code, message) => new GoalServiceError(code, message)
const resolveDb = (targetDb) => targetDb ?? db

function cleanRequiredText(value, max, label) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw fail(GOAL_ERROR_CODES.INVALID_INPUT, `${label} boş olamaz.`)
  if (text.length > max) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, `${label} en fazla ${max} karakter olabilir.`)
  }
  return text
}

function cleanOptionalText(value, max, label) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, `${label} metin olmalıdır.`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, `${label} en fazla ${max} karakter olabilir.`)
  }
  return text
}

function cleanOptionalDate(value, label) {
  if (value === undefined || value === null || value === '') return null
  if (!isValidCalendarDateKey(value)) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, `${label} geçerli bir tarih olmalı (YYYY-AA-GG).`)
  }
  return value
}

/* ================= SAF İLERLEME HESAPLAMA ================= */

export function computeProjectProgress(project, tasks = []) {
  if (!project) return null
  if (project.status === PROJECT_STATUS.COMPLETED) return 100
  const own = (tasks ?? []).filter((t) => t && !t.isDeleted && t.projectId === project.id)
  if (own.length === 0) return null
  const sum = own.reduce((acc, t) => acc + normalizeProgress(t.progress), 0)
  return Math.round(sum / own.length)
}

/**
 * Hedef ilerlemesini bağlı kilometre taşları ve görevlerden (doğrudan + proje üzerinden)
 * otomatik hesaplar. Çocuğu olmayan hedef için null döner (arayüzde zarifçe "—" gösterilir).
 */
export function computeGoalProgress(goal, { milestones = [], projects = [], tasks = [] } = {}) {
  if (!goal) return null
  if (goal.status === GOAL_STATUS.COMPLETED) return 100

  const ownMilestones = (milestones ?? []).filter((m) => m && m.goalId === goal.id)
  const ownProjectIds = new Set(
    (projects ?? []).filter((p) => p && p.goalId === goal.id).map((p) => p.id)
  )

  const seenTasks = new Set()
  const ownTasks = []
  for (const t of tasks ?? []) {
    if (!t || t.isDeleted || seenTasks.has(t.id)) continue
    if (t.goalId === goal.id || (t.projectId && ownProjectIds.has(t.projectId))) {
      seenTasks.add(t.id)
      ownTasks.push(t)
    }
  }

  let milestoneAvg = null
  if (ownMilestones.length > 0) {
    const score = ownMilestones.reduce((sum, m) => {
      if (m.status === MILESTONE_STATUS.COMPLETED) return sum + 100
      if (m.status === MILESTONE_STATUS.IN_PROGRESS) return sum + 50
      return sum
    }, 0)
    milestoneAvg = score / ownMilestones.length
  }

  let taskAvg = null
  if (ownTasks.length > 0) {
    const sum = ownTasks.reduce((acc, t) => acc + normalizeProgress(t.progress), 0)
    taskAvg = sum / ownTasks.length
  }

  if (milestoneAvg !== null && taskAvg !== null) {
    return Math.round(milestoneAvg * 0.5 + taskAvg * 0.5)
  }
  if (milestoneAvg !== null) return Math.round(milestoneAvg)
  if (taskAvg !== null) return Math.round(taskAvg)
  return null
}

/* ================= OKUMA ================= */

const STATUS_RANK = { active: 0, paused: 1, completed: 2, archived: 3 }
const HORIZON_RANK = { short: 0, medium: 1, long: 2 }

export async function getGoals(targetDb = null) {
  const database = resolveDb(targetDb)
  const all = await database.goals.toArray()
  return all.sort(
    (a, b) =>
      (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
      (HORIZON_RANK[a.horizon] ?? 9) - (HORIZON_RANK[b.horizon] ?? 9) ||
      (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31') ||
      b.updatedAt.localeCompare(a.updatedAt)
  )
}

export async function getMilestones(goalId = null, targetDb = null) {
  const database = resolveDb(targetDb)
  const list = goalId
    ? await database.milestones.where('goalId').equals(goalId).toArray()
    : await database.milestones.toArray()
  return list.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
}

export async function getProjects(goalId = null, targetDb = null) {
  const database = resolveDb(targetDb)
  const list = goalId
    ? await database.projects.where('goalId').equals(goalId).toArray()
    : await database.projects.toArray()
  return list.sort(
    (a, b) =>
      (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
      (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31') ||
      b.updatedAt.localeCompare(a.updatedAt)
  )
}

export async function getGoalsOverview(targetDb = null) {
  const database = resolveDb(targetDb)
  const [goals, milestones, projects, tasks, habits, notes] = await Promise.all([
    getGoals(database),
    getMilestones(null, database),
    getProjects(null, database),
    database.tasks.toArray(),
    database.habits.toArray(),
    database.notes.toArray(),
  ])
  const liveTasks = tasks.filter((t) => !t.isDeleted)
  return { goals, milestones, projects, tasks: liveTasks, habits, notes }
}

/* ================= HEDEFLER (GOALS) ================= */

async function assertNoGoalCycle(goalId, parentGoalId, database) {
  if (!parentGoalId) return
  if (goalId && goalId === parentGoalId) {
    throw fail(GOAL_ERROR_CODES.CYCLE_DETECTED, 'Bir hedef kendi üst hedefi olamaz.')
  }
  const visited = new Set(goalId ? [goalId] : [])
  let cursor = parentGoalId
  while (cursor) {
    if (visited.has(cursor)) {
      throw fail(GOAL_ERROR_CODES.CYCLE_DETECTED, 'Üst hedef zincirinde döngü tespit edildi.')
    }
    visited.add(cursor)
    const parent = await database.goals.get(cursor)
    if (!parent) {
      throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Seçilen üst hedef bulunamadı.')
    }
    cursor = parent.parentGoalId
  }
}

export async function createGoal(
  {
    title,
    description = '',
    horizon = GOAL_HORIZON.MEDIUM,
    category = '',
    status = GOAL_STATUS.ACTIVE,
    startDate = null,
    targetDate = null,
    parentGoalId = null,
  },
  targetDb = null
) {
  const cleanedTitle = cleanRequiredText(title, GOAL_TITLE_MAX, 'Hedef başlığı')
  const cleanedDesc = cleanOptionalText(description, GOAL_DESC_MAX, 'Açıklama')
  const cleanedCategory = cleanOptionalText(category, GOAL_CATEGORY_MAX, 'Kategori')
  if (!ALL_GOAL_HORIZONS.includes(horizon)) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz vade seçimi.')
  }
  if (!ALL_GOAL_STATUSES.includes(status)) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz hedef durumu.')
  }
  const cleanedStart = cleanOptionalDate(startDate, 'Başlangıç tarihi')
  const cleanedTarget = cleanOptionalDate(targetDate, 'Hedef tarihi')
  const normalizedParent = parentGoalId || null

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.goals, async () => {
    await assertNoGoalCycle(null, normalizedParent, database)
    const now = nowISO()
    const goal = {
      id: newId(),
      title: cleanedTitle,
      description: cleanedDesc,
      horizon,
      category: cleanedCategory,
      status,
      startDate: cleanedStart,
      targetDate: cleanedTarget,
      parentGoalId: normalizedParent,
      completedAt: status === GOAL_STATUS.COMPLETED ? now : null,
      createdAt: now,
      updatedAt: now,
    }
    await database.goals.add(goal)
    return goal
  })
}

export async function updateGoal(id, patch = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.goals, async () => {
    const existing = await database.goals.get(id)
    if (!existing) throw fail(GOAL_ERROR_CODES.NOT_FOUND, 'Hedef bulunamadı.')

    const changes = {}
    if (patch.title !== undefined) {
      changes.title = cleanRequiredText(patch.title, GOAL_TITLE_MAX, 'Hedef başlığı')
    }
    if (patch.description !== undefined) {
      changes.description = cleanOptionalText(patch.description, GOAL_DESC_MAX, 'Açıklama')
    }
    if (patch.category !== undefined) {
      changes.category = cleanOptionalText(patch.category, GOAL_CATEGORY_MAX, 'Kategori')
    }
    if (patch.horizon !== undefined) {
      if (!ALL_GOAL_HORIZONS.includes(patch.horizon)) {
        throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz vade seçimi.')
      }
      changes.horizon = patch.horizon
    }
    if (patch.status !== undefined) {
      if (!ALL_GOAL_STATUSES.includes(patch.status)) {
        throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz hedef durumu.')
      }
      changes.status = patch.status
      if (patch.status === GOAL_STATUS.COMPLETED && !existing.completedAt) {
        changes.completedAt = nowISO()
      } else if (patch.status !== GOAL_STATUS.COMPLETED) {
        changes.completedAt = null
      }
    }
    if (patch.startDate !== undefined) {
      changes.startDate = cleanOptionalDate(patch.startDate, 'Başlangıç tarihi')
    }
    if (patch.targetDate !== undefined) {
      changes.targetDate = cleanOptionalDate(patch.targetDate, 'Hedef tarihi')
    }
    if (patch.parentGoalId !== undefined) {
      const nextParent = patch.parentGoalId || null
      await assertNoGoalCycle(id, nextParent, database)
      changes.parentGoalId = nextParent
    }

    changes.updatedAt = nowISO()
    await database.goals.update(id, changes)
    return database.goals.get(id)
  })
}

/**
 * Hedef silme (güvenli FK kuralı):
 * - Bağlı Projeler, Görevler, Alışkanlıklar, Notlar, Harekete Geçme ve Alt Hedeflerin
 *   goalId/parentGoalId alanı null yapılır (asla sessizce silinmezler).
 * - Hedefe ait Kilometre Taşları silinir ve bu kilometre taşlarına bağlı projelerin
 *   milestoneId alanı null yapılır.
 */
export async function deleteGoal(id, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction(
    'rw',
    [
      database.goals,
      database.milestones,
      database.projects,
      database.tasks,
      database.habits,
      database.notes,
      database.takingActions,
    ],
    async () => {
      const existing = await database.goals.get(id)
      if (!existing) throw fail(GOAL_ERROR_CODES.NOT_FOUND, 'Hedef bulunamadı.')

      const now = nowISO()
      const childMilestones = await database.milestones.where('goalId').equals(id).toArray()
      const deletedMilestoneIds = new Set(childMilestones.map((m) => m.id))

      // Alt hedeflerin parentGoalId alanını null yap
      const subgoals = await database.goals.where('parentGoalId').equals(id).toArray()
      for (const sg of subgoals) {
        await database.goals.update(sg.id, { parentGoalId: null, updatedAt: now })
      }

      // Bağlı projelerin goalId (ve silinen kilometre taşlarına bağlıysa milestoneId) alanını null yap
      const allProjects = await database.projects.toArray()
      for (const proj of allProjects) {
        const needsGoal = proj.goalId === id
        const needsMs = proj.milestoneId && deletedMilestoneIds.has(proj.milestoneId)
        if (needsGoal || needsMs) {
          await database.projects.update(proj.id, {
            ...(needsGoal ? { goalId: null } : {}),
            ...(needsMs ? { milestoneId: null } : {}),
            updatedAt: now,
          })
        }
      }

      // Bağlı görevlerin goalId alanını null yap (görevler korunur)
      const linkedTasks = await database.tasks.where('goalId').equals(id).toArray()
      for (const task of linkedTasks) {
        await database.tasks.update(task.id, {
          goalId: null,
          updatedAt: now,
          revision: (task.revision ?? 0) + 1,
        })
      }

      // Bağlı alışkanlıkların goalId alanını null yap
      const linkedHabits = await database.habits.where('goalId').equals(id).toArray()
      for (const habit of linkedHabits) {
        await database.habits.update(habit.id, { goalId: null, updatedAt: now })
      }

      // Bağlı notların linkedGoalId alanını null yap
      const linkedNotes = await database.notes.where('linkedGoalId').equals(id).toArray()
      for (const note of linkedNotes) {
        await database.notes.update(note.id, { linkedGoalId: null, updatedAt: now })
      }

      // Bağlı Harekete Geçme kayıtlarının goalId alanını null yap
      const linkedActions = await database.takingActions.where('goalId').equals(id).toArray()
      for (const action of linkedActions) {
        await database.takingActions.update(action.id, {
          goalId: null,
          updatedAt: now,
          revision: (action.revision ?? 0) + 1,
        })
      }

      // Hedefe bağlı kilometre taşlarını ve hedefin kendisini sil
      if (childMilestones.length > 0) {
        await database.milestones.bulkDelete(childMilestones.map((m) => m.id))
      }
      await database.goals.delete(id)
    }
  )
}

/* ================= KİLOMETRE TAŞLARI (MILESTONES) ================= */

export async function createMilestone(
  { goalId, title, description = '', targetDate = null, status = MILESTONE_STATUS.PENDING },
  targetDb = null
) {
  const cleanedTitle = cleanRequiredText(title, GOAL_TITLE_MAX, 'Kilometre taşı başlığı')
  const cleanedDesc = cleanOptionalText(description, GOAL_DESC_MAX, 'Açıklama')
  const cleanedTarget = cleanOptionalDate(targetDate, 'Hedef tarihi')
  if (!ALL_MILESTONE_STATUSES.includes(status)) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz kilometre taşı durumu.')
  }

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.goals, database.milestones, async () => {
    const goal = await database.goals.get(goalId)
    if (!goal) throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçerli bir hedef seç.')

    const siblings = await database.milestones.where('goalId').equals(goalId).toArray()
    const nextOrder = siblings.reduce((max, m) => Math.max(max, m.order), -1) + 1
    const now = nowISO()
    const milestone = {
      id: newId(),
      goalId,
      title: cleanedTitle,
      description: cleanedDesc,
      targetDate: cleanedTarget,
      status,
      order: nextOrder,
      completedAt: status === MILESTONE_STATUS.COMPLETED ? now : null,
      createdAt: now,
      updatedAt: now,
    }
    await database.milestones.add(milestone)
    return milestone
  })
}

export async function updateMilestone(id, patch = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.milestones, async () => {
    const existing = await database.milestones.get(id)
    if (!existing) throw fail(GOAL_ERROR_CODES.NOT_FOUND, 'Kilometre taşı bulunamadı.')

    const changes = {}
    if (patch.title !== undefined) {
      changes.title = cleanRequiredText(patch.title, GOAL_TITLE_MAX, 'Kilometre taşı başlığı')
    }
    if (patch.description !== undefined) {
      changes.description = cleanOptionalText(patch.description, GOAL_DESC_MAX, 'Açıklama')
    }
    if (patch.targetDate !== undefined) {
      changes.targetDate = cleanOptionalDate(patch.targetDate, 'Hedef tarihi')
    }
    if (patch.status !== undefined) {
      if (!ALL_MILESTONE_STATUSES.includes(patch.status)) {
        throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz kilometre taşı durumu.')
      }
      changes.status = patch.status
      changes.completedAt =
        patch.status === MILESTONE_STATUS.COMPLETED ? existing.completedAt ?? nowISO() : null
    }
    if (patch.order !== undefined) {
      if (!Number.isInteger(patch.order) || patch.order < 0) {
        throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Sıra negatif olmayan tam sayı olmalı.')
      }
      changes.order = patch.order
    }
    changes.updatedAt = nowISO()
    await database.milestones.update(id, changes)
    return database.milestones.get(id)
  })
}

export async function reorderMilestones(goalId, orderedIds, targetDb = null) {
  if (!Array.isArray(orderedIds)) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Sıralama listesi geçersiz.')
  }
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.milestones, async () => {
    const siblings = await database.milestones.where('goalId').equals(goalId).toArray()
    const siblingMap = new Map(siblings.map((m) => [m.id, m]))
    const now = nowISO()
    let order = 0
    for (const msId of orderedIds) {
      if (!siblingMap.has(msId)) continue
      await database.milestones.update(msId, { order, updatedAt: now })
      order += 1
    }
  })
}

export async function deleteMilestone(id, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.milestones, database.projects, async () => {
    const existing = await database.milestones.get(id)
    if (!existing) throw fail(GOAL_ERROR_CODES.NOT_FOUND, 'Kilometre taşı bulunamadı.')

    const now = nowISO()
    const linkedProjects = await database.projects.where('milestoneId').equals(id).toArray()
    for (const proj of linkedProjects) {
      await database.projects.update(proj.id, { milestoneId: null, updatedAt: now })
    }
    await database.milestones.delete(id)
  })
}

/* ================= PROJELER (PROJECTS) ================= */

export async function createProject(
  {
    title,
    description = '',
    status = PROJECT_STATUS.ACTIVE,
    goalId = null,
    milestoneId = null,
    targetDate = null,
  },
  targetDb = null
) {
  const cleanedTitle = cleanRequiredText(title, GOAL_TITLE_MAX, 'Proje başlığı')
  const cleanedDesc = cleanOptionalText(description, GOAL_DESC_MAX, 'Açıklama')
  const cleanedTarget = cleanOptionalDate(targetDate, 'Hedef tarihi')
  if (!ALL_PROJECT_STATUSES.includes(status)) {
    throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz proje durumu.')
  }

  const database = resolveDb(targetDb)
  return database.transaction('rw', database.projects, database.goals, database.milestones, async () => {
    let finalGoalId = goalId || null
    const finalMilestoneId = milestoneId || null

    if (finalMilestoneId) {
      const ms = await database.milestones.get(finalMilestoneId)
      if (!ms) throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Seçilen kilometre taşı bulunamadı.')
      if (finalGoalId && ms.goalId !== finalGoalId) {
        throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Kilometre taşı seçilen hedefe ait değil.')
      }
      finalGoalId = ms.goalId
    }
    if (finalGoalId) {
      const goal = await database.goals.get(finalGoalId)
      if (!goal) throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
    }

    const now = nowISO()
    const project = {
      id: newId(),
      title: cleanedTitle,
      description: cleanedDesc,
      status,
      goalId: finalGoalId,
      milestoneId: finalMilestoneId,
      targetDate: cleanedTarget,
      createdAt: now,
      updatedAt: now,
    }
    await database.projects.add(project)
    return project
  })
}

export async function updateProject(id, patch = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.projects, database.goals, database.milestones, async () => {
    const existing = await database.projects.get(id)
    if (!existing) throw fail(GOAL_ERROR_CODES.NOT_FOUND, 'Proje bulunamadı.')

    const changes = {}
    if (patch.title !== undefined) {
      changes.title = cleanRequiredText(patch.title, GOAL_TITLE_MAX, 'Proje başlığı')
    }
    if (patch.description !== undefined) {
      changes.description = cleanOptionalText(patch.description, GOAL_DESC_MAX, 'Açıklama')
    }
    if (patch.status !== undefined) {
      if (!ALL_PROJECT_STATUSES.includes(patch.status)) {
        throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Geçersiz proje durumu.')
      }
      changes.status = patch.status
    }
    if (patch.targetDate !== undefined) {
      changes.targetDate = cleanOptionalDate(patch.targetDate, 'Hedef tarihi')
    }

    const nextGoalId = patch.goalId !== undefined ? patch.goalId || null : existing.goalId
    let nextMilestoneId =
      patch.milestoneId !== undefined ? patch.milestoneId || null : existing.milestoneId

    if (nextGoalId) {
      const goal = await database.goals.get(nextGoalId)
      if (!goal) throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Seçilen hedef bulunamadı.')
    }
    if (nextMilestoneId) {
      const ms = await database.milestones.get(nextMilestoneId)
      if (!ms) throw fail(GOAL_ERROR_CODES.INVALID_INPUT, 'Seçilen kilometre taşı bulunamadı.')
      if (nextGoalId && ms.goalId !== nextGoalId) {
        nextMilestoneId = null
      }
    }
    if (patch.goalId !== undefined) changes.goalId = nextGoalId
    if (patch.milestoneId !== undefined || nextMilestoneId !== existing.milestoneId) {
      changes.milestoneId = nextMilestoneId
    }

    changes.updatedAt = nowISO()
    await database.projects.update(id, changes)
    return database.projects.get(id)
  })
}

export async function deleteProject(id, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction('rw', database.projects, database.tasks, database.notes, async () => {
    const existing = await database.projects.get(id)
    if (!existing) throw fail(GOAL_ERROR_CODES.NOT_FOUND, 'Proje bulunamadı.')

    const now = nowISO()
    const linkedTasks = await database.tasks.where('projectId').equals(id).toArray()
    for (const task of linkedTasks) {
      await database.tasks.update(task.id, {
        projectId: null,
        updatedAt: now,
        revision: (task.revision ?? 0) + 1,
      })
    }
    const linkedNotes = await database.notes.where('linkedProjectId').equals(id).toArray()
    for (const note of linkedNotes) {
      await database.notes.update(note.id, { linkedProjectId: null, updatedAt: now })
    }
    await database.projects.delete(id)
  })
}
