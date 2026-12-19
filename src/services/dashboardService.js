// src/services/dashboardService.js
// Ana Panel (Personal Command Center) için toplu (batched) okuma ve Global Arama servisi.
// N+1 sorgu döngüsü olmadan tüm veriyi tek seferde Promise.all ile çeker.

import { db } from '../db/database.js'
import { GOAL_STATUS, MILESTONE_STATUS, PROJECT_STATUS, computeGoalProgress } from '../db/goalService.js'
import { HABIT_LOG_STATUS, computeHabitStats, isHabitScheduledOnDate } from '../db/habitService.js'
import { TASK_STATUS } from '../db/taskService.js'
import { diffDateKeys, shiftDateKey, todayKey } from '../utils/dateUtils.js'

const resolveDb = (targetDb) => targetDb ?? db

export async function getDashboardSnapshot(refDate = todayKey(), targetDb = null) {
  const database = resolveDb(targetDb)
  const weekStart = shiftDateKey(refDate, -6)

  const [
    categories,
    tasks,
    subtasks,
    goals,
    milestones,
    projects,
    habits,
    habitLogs,
    todayPlan,
    weekPlans,
    notes,
    takingActions,
  ] = await Promise.all([
    database.categories.toArray(),
    database.tasks.toArray(),
    database.subtasks.toArray(),
    database.goals.toArray(),
    database.milestones.toArray(),
    database.projects.toArray(),
    database.habits.toArray(),
    database.habitLogs.toArray(),
    database.dailyPlans.get(refDate),
    database.dailyPlans.where('date').between(weekStart, refDate, true, true).toArray(),
    database.notes.toArray(),
    database.takingActions.toArray(),
  ])

  const liveCategories = categories.filter((c) => !c.isDeleted)
  const categoryById = new Map(liveCategories.map((c) => [c.id, c]))

  const liveTasks = tasks.filter((t) => !t.isDeleted)
  const subtasksByTask = new Map()
  for (const s of subtasks) {
    if (s.isDeleted) continue
    if (!subtasksByTask.has(s.taskId)) subtasksByTask.set(s.taskId, [])
    subtasksByTask.get(s.taskId).push(s)
  }

  const activeTasks = liveTasks
    .filter((t) => t.status === TASK_STATUS.ACTIVE)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((task) => ({
      ...task,
      subtasks: (subtasksByTask.get(task.id) ?? []).sort((a, b) => a.order - b.order),
    }))

  // Bugünkü planlı alışkanlıklar
  const logsByHabit = new Map()
  for (const log of habitLogs) {
    if (!logsByHabit.has(log.habitId)) logsByHabit.set(log.habitId, [])
    logsByHabit.get(log.habitId).push(log)
  }

  const activeHabits = habits.filter((h) => !h.archived)
  const todayHabits = activeHabits
    .filter((h) => isHabitScheduledOnDate(h, refDate))
    .map((habit) => {
      const logs = logsByHabit.get(habit.id) ?? []
      return {
        ...habit,
        todayLog: logs.find((l) => l.date === refDate) ?? null,
        stats: computeHabitStats(habit, logs, refDate),
      }
    })

  // Aktif hedefler + ilerleme
  const activeGoals = goals
    .filter((g) => g.status === GOAL_STATUS.ACTIVE)
    .map((goal) => ({
      ...goal,
      progress: computeGoalProgress(goal, { milestones, projects, tasks: liveTasks }),
    }))
    .sort(
      (a, b) =>
        (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31') ||
        b.updatedAt.localeCompare(a.updatedAt)
    )

  // Yaklaşan tarihler (önümüzdeki 30 gün + en fazla 7 gün gecikmiş aktif kalemler)
  const horizonEnd = shiftDateKey(refDate, 30)
  const overdueFloor = shiftDateKey(refDate, -7)
  const goalById = new Map(goals.map((g) => [g.id, g]))
  const upcomingDeadlines = []

  for (const g of goals) {
    if (g.status !== GOAL_STATUS.ACTIVE || !g.targetDate) continue
    if (g.targetDate >= overdueFloor && g.targetDate <= horizonEnd) {
      upcomingDeadlines.push({
        id: `goal-${g.id}`,
        entityId: g.id,
        kind: 'goal',
        title: g.title,
        date: g.targetDate,
        daysLeft: diffDateKeys(refDate, g.targetDate),
      })
    }
  }
  for (const m of milestones) {
    if (m.status === MILESTONE_STATUS.COMPLETED || !m.targetDate) continue
    const parent = goalById.get(m.goalId)
    if (!parent || parent.status === GOAL_STATUS.ARCHIVED) continue
    if (m.targetDate >= overdueFloor && m.targetDate <= horizonEnd) {
      upcomingDeadlines.push({
        id: `milestone-${m.id}`,
        entityId: m.goalId,
        kind: 'milestone',
        title: m.title,
        subtitle: parent.title,
        date: m.targetDate,
        daysLeft: diffDateKeys(refDate, m.targetDate),
      })
    }
  }
  for (const p of projects) {
    if (p.status !== PROJECT_STATUS.ACTIVE || !p.targetDate) continue
    if (p.targetDate >= overdueFloor && p.targetDate <= horizonEnd) {
      upcomingDeadlines.push({
        id: `project-${p.id}`,
        entityId: p.goalId || p.id,
        kind: 'project',
        title: p.title,
        subtitle: p.goalId ? goalById.get(p.goalId)?.title : undefined,
        date: p.targetDate,
        daysLeft: diffDateKeys(refDate, p.targetDate),
      })
    }
  }
  upcomingDeadlines.sort((a, b) => a.date.localeCompare(b.date))

  // 7 günlük haftalık özet
  const weekHabitCompletions = habitLogs.filter(
    (l) => l.date >= weekStart && l.date <= refDate && l.status === HABIT_LOG_STATUS.COMPLETED
  ).length
  let weekPrioritiesDone = 0
  let weekPrioritiesTotal = 0
  for (const plan of weekPlans) {
    for (const p of plan.priorities ?? []) {
      weekPrioritiesTotal += 1
      if (p.completed) weekPrioritiesDone += 1
    }
  }
  const weekTasksCompleted = liveTasks.filter((t) => {
    if (!t.completedAt) return false
    const d = t.completedAt.slice(0, 10)
    return d >= weekStart && d <= refDate
  }).length

  // Son / sabitlenmiş notlar (en fazla 4)
  const recentNotes = notes
    .filter((n) => !n.archived)
    .sort(
      (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt)
    )
    .slice(0, 4)

  // Son Harekete Geçme kayıtları (en fazla 4)
  const recentActions = takingActions
    .filter((a) => !a.isDeleted)
    .sort(
      (a, b) => b.actionDate.localeCompare(a.actionDate) || b.createdAt.localeCompare(a.createdAt)
    )
    .slice(0, 4)

  // Bugünün kısa ilerleme yüzdesi (öncelikler + bugünkü alışkanlıklar)
  const priorities = todayPlan?.priorities ?? []
  const todayTotalItems = priorities.length + todayHabits.length
  const todayDoneItems =
    priorities.filter((p) => p.completed).length +
    todayHabits.filter((h) => h.todayLog?.status === HABIT_LOG_STATUS.COMPLETED).length
  const todayScore = todayTotalItems > 0 ? Math.round((todayDoneItems / todayTotalItems) * 100) : null

  return {
    date: refDate,
    categoryById,
    goalById,
    todayPlan: todayPlan ?? null,
    todayScore,
    todayDoneItems,
    todayTotalItems,
    activeTasks,
    allLiveTasks: liveTasks,
    todayHabits,
    activeGoals,
    upcomingDeadlines: upcomingDeadlines.slice(0, 8),
    weekly: {
      habitCompletions: weekHabitCompletions,
      prioritiesDone: weekPrioritiesDone,
      prioritiesTotal: weekPrioritiesTotal,
      tasksCompleted: weekTasksCompleted,
    },
    recentNotes,
    recentActions,
  }
}

/**
 * Yerel Global Arama: Hedefler, Projeler, Görevler, Alışkanlıklar, Notlar,
 * Harekete Geçme ve Günlük Planlar arasında anlık arama yapar.
 */
export async function globalSearch(query, targetDb = null) {
  const q = typeof query === 'string' ? query.trim().toLocaleLowerCase('tr') : ''
  if (!q) return []

  const database = resolveDb(targetDb)
  const [goals, projects, tasks, habits, notes, dailyPlans, takingActions] = await Promise.all([
    database.goals.toArray(),
    database.projects.toArray(),
    database.tasks.toArray(),
    database.habits.toArray(),
    database.notes.toArray(),
    database.dailyPlans.toArray(),
    database.takingActions.toArray(),
  ])

  const results = []
  const matches = (...fields) =>
    fields
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr')
      .includes(q)

  for (const g of goals) {
    if (matches(g.title, g.description, g.category)) {
      results.push({
        id: `goal-${g.id}`,
        entityId: g.id,
        kind: 'goal',
        tab: 'goals',
        title: g.title,
        subtitle: g.category || 'Hedef',
      })
    }
  }
  for (const p of projects) {
    if (matches(p.title, p.description)) {
      results.push({
        id: `project-${p.id}`,
        entityId: p.goalId || p.id,
        kind: 'project',
        tab: 'goals',
        title: p.title,
        subtitle: 'Proje',
      })
    }
  }
  for (const t of tasks) {
    if (t.isDeleted) continue
    if (matches(t.title)) {
      results.push({
        id: `task-${t.id}`,
        entityId: t.id,
        kind: t.type === 'course' ? 'course' : 'task',
        tab: t.type === 'course' ? 'university' : 'tasks',
        title: t.title,
        subtitle: `%${t.progress} · ${t.status === 'active' ? 'Aktif' : t.status === 'backlog' ? 'Havuz' : 'Arşiv'}`,
      })
    }
  }
  for (const h of habits) {
    if (matches(h.title, h.description, h.category)) {
      results.push({
        id: `habit-${h.id}`,
        entityId: h.id,
        kind: 'habit',
        tab: 'habits',
        title: h.title,
        subtitle: h.category || 'Alışkanlık',
      })
    }
  }
  for (const n of notes) {
    if (matches(n.title, n.content, n.category, ...(n.tags ?? []))) {
      results.push({
        id: `note-${n.id}`,
        entityId: n.id,
        kind: 'note',
        tab: 'notes',
        title: n.title,
        subtitle: n.archived ? 'Fikir Arşivi' : n.category || 'Not',
      })
    }
  }
  for (const a of takingActions) {
    if (a.isDeleted) continue
    if (matches(a.title, a.note)) {
      results.push({
        id: `action-${a.id}`,
        entityId: a.id,
        kind: 'action',
        tab: 'actions',
        title: a.title,
        subtitle: a.actionDate,
      })
    }
  }
  for (const d of dailyPlans) {
    const pTexts = (d.priorities ?? []).map((p) => p.text).join(' ')
    if (matches(d.date, pTexts, d.focusNote, d.dailyNote, d.reflection)) {
      results.push({
        id: `daily-${d.date}`,
        entityId: d.date,
        kind: 'daily',
        tab: 'daily',
        title: `Günlük Plan · ${d.date}`,
        subtitle: (d.priorities?.[0]?.text || d.focusNote || d.reflection || '').slice(0, 70),
      })
    }
  }

  return results.slice(0, 30)
}
