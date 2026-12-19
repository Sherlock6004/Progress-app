// src/db/noteService.js
// Notlar ve Fikirler (notes) servis katmanı.
// Hızlı yakalama, çoklu etiket, sabitleme (pinned), Fikir Arşivi (archived),
// anlık arama ve hedef/proje/görev/gün çift yönlü bağlama desteği.

import { db, newId, nowISO } from './database.js'
import { isValidCalendarDateKey } from '../utils/dateUtils.js'

export const NOTE_TITLE_MAX = 120
export const NOTE_CONTENT_MAX = 20000
export const NOTE_CATEGORY_MAX = 40
export const NOTE_TAG_MAX = 30
export const NOTE_MAX_TAGS = 15

export const NOTE_ERROR_CODES = Object.freeze({
  NOT_FOUND: 'NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
})

export class NoteServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'NoteServiceError'
    this.code = code
  }
}

const fail = (code, message) => new NoteServiceError(code, message)
const resolveDb = (targetDb) => targetDb ?? db

function cleanText(value, max, label) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw fail(NOTE_ERROR_CODES.INVALID_INPUT, `${label} metin olmalıdır.`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw fail(NOTE_ERROR_CODES.INVALID_INPUT, `${label} en fazla ${max} karakter olabilir.`)
  }
  return text
}

export function normalizeTags(tagsInput) {
  const raw = Array.isArray(tagsInput)
    ? tagsInput
    : typeof tagsInput === 'string'
      ? tagsInput.split(',')
      : []

  const cleaned = []
  const seen = new Set()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const tag = item.trim().replace(/^#+/, '').toLocaleLowerCase('tr')
    if (!tag) continue
    if (tag.length > NOTE_TAG_MAX) {
      throw fail(
        NOTE_ERROR_CODES.INVALID_INPUT,
        `Etiket en fazla ${NOTE_TAG_MAX} karakter olabilir.`
      )
    }
    if (!seen.has(tag)) {
      seen.add(tag)
      cleaned.push(tag)
    }
  }
  if (cleaned.length > NOTE_MAX_TAGS) {
    throw fail(NOTE_ERROR_CODES.INVALID_INPUT, `En fazla ${NOTE_MAX_TAGS} etiket eklenebilir.`)
  }
  return cleaned
}

async function validateLinks({ linkedGoalId, linkedProjectId, linkedTaskId, dailyDate }, database) {
  const gId = linkedGoalId || null
  const pId = linkedProjectId || null
  const tId = linkedTaskId || null
  const dDate = dailyDate || null

  if (gId) {
    const goal = await database.goals.get(gId)
    if (!goal) throw fail(NOTE_ERROR_CODES.INVALID_INPUT, 'Bağlanacak hedef bulunamadı.')
  }
  if (pId) {
    const proj = await database.projects.get(pId)
    if (!proj) throw fail(NOTE_ERROR_CODES.INVALID_INPUT, 'Bağlanacak proje bulunamadı.')
  }
  if (tId) {
    const task = await database.tasks.get(tId)
    if (!task || task.isDeleted) {
      throw fail(NOTE_ERROR_CODES.INVALID_INPUT, 'Bağlanacak görev bulunamadı.')
    }
  }
  if (dDate && !isValidCalendarDateKey(dDate)) {
    throw fail(NOTE_ERROR_CODES.INVALID_INPUT, 'Bağlı tarih geçersiz (YYYY-AA-GG).')
  }
  return { linkedGoalId: gId, linkedProjectId: pId, linkedTaskId: tId, dailyDate: dDate }
}

/* ================= OKUMA & FİLTRELEME ================= */

export function filterNotes(
  notes,
  {
    query = '',
    category = 'all',
    tag = 'all',
    pinnedOnly = false,
    archived = false,
    linkedGoalId = null,
    linkedProjectId = null,
    linkedTaskId = null,
    dailyDate = null,
  } = {}
) {
  const q = query.trim().toLocaleLowerCase('tr')
  return (notes ?? [])
    .filter((note) => {
      if (archived !== 'all' && Boolean(note.archived) !== Boolean(archived)) return false
      if (pinnedOnly && !note.pinned) return false
      if (category && category !== 'all' && note.category !== category) return false
      if (tag && tag !== 'all' && !(note.tags ?? []).includes(tag)) return false
      if (linkedGoalId && note.linkedGoalId !== linkedGoalId) return false
      if (linkedProjectId && note.linkedProjectId !== linkedProjectId) return false
      if (linkedTaskId && note.linkedTaskId !== linkedTaskId) return false
      if (dailyDate && note.dailyDate !== dailyDate) return false
      if (q) {
        const haystack = [note.title, note.content, note.category, ...(note.tags ?? [])]
          .join(' ')
          .toLocaleLowerCase('tr')
        if (!haystack.includes(q)) return false
      }
      return true
    })
    .sort(
      (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt)
    )
}

export async function getNotes(filters = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  const all = await database.notes.toArray()
  return filterNotes(all, filters)
}

/* ================= YAZMA ================= */

export async function createNote(
  {
    title = '',
    content = '',
    category = '',
    tags = [],
    pinned = false,
    archived = false,
    linkedGoalId = null,
    linkedProjectId = null,
    linkedTaskId = null,
    dailyDate = null,
  },
  targetDb = null
) {
  const cleanedTitle = cleanText(title, NOTE_TITLE_MAX, 'Başlık')
  const cleanedContent = cleanText(content, NOTE_CONTENT_MAX, 'İçerik')
  if (!cleanedTitle && !cleanedContent) {
    throw fail(NOTE_ERROR_CODES.INVALID_INPUT, 'Başlık veya içerik alanlarından en az biri dolu olmalı.')
  }
  const finalTitle =
    cleanedTitle || cleanedContent.split('\n')[0].slice(0, 60) || 'Başlıksız Not'
  const cleanedCategory = cleanText(category, NOTE_CATEGORY_MAX, 'Kategori')
  const cleanedTags = normalizeTags(tags)

  const database = resolveDb(targetDb)
  return database.transaction(
    'rw',
    [database.notes, database.goals, database.projects, database.tasks],
    async () => {
      const links = await validateLinks(
        { linkedGoalId, linkedProjectId, linkedTaskId, dailyDate },
        database
      )
      const now = nowISO()
      const note = {
        id: newId(),
        title: finalTitle,
        content: cleanedContent,
        category: cleanedCategory,
        tags: cleanedTags,
        pinned: Boolean(pinned),
        archived: Boolean(archived),
        ...links,
        createdAt: now,
        updatedAt: now,
      }
      await database.notes.add(note)
      return note
    }
  )
}

export async function updateNote(id, patch = {}, targetDb = null) {
  const database = resolveDb(targetDb)
  return database.transaction(
    'rw',
    [database.notes, database.goals, database.projects, database.tasks],
    async () => {
      const existing = await database.notes.get(id)
      if (!existing) throw fail(NOTE_ERROR_CODES.NOT_FOUND, 'Not bulunamadı.')

      const changes = {}
      if (patch.title !== undefined) {
        const t = cleanText(patch.title, NOTE_TITLE_MAX, 'Başlık')
        if (!t) throw fail(NOTE_ERROR_CODES.INVALID_INPUT, 'Başlık boş olamaz.')
        changes.title = t
      }
      if (patch.content !== undefined) {
        changes.content = cleanText(patch.content, NOTE_CONTENT_MAX, 'İçerik')
      }
      if (patch.category !== undefined) {
        changes.category = cleanText(patch.category, NOTE_CATEGORY_MAX, 'Kategori')
      }
      if (patch.tags !== undefined) {
        changes.tags = normalizeTags(patch.tags)
      }
      if (patch.pinned !== undefined) changes.pinned = Boolean(patch.pinned)
      if (patch.archived !== undefined) changes.archived = Boolean(patch.archived)

      if (
        patch.linkedGoalId !== undefined ||
        patch.linkedProjectId !== undefined ||
        patch.linkedTaskId !== undefined ||
        patch.dailyDate !== undefined
      ) {
        const links = await validateLinks(
          {
            linkedGoalId: patch.linkedGoalId !== undefined ? patch.linkedGoalId : existing.linkedGoalId,
            linkedProjectId:
              patch.linkedProjectId !== undefined ? patch.linkedProjectId : existing.linkedProjectId,
            linkedTaskId: patch.linkedTaskId !== undefined ? patch.linkedTaskId : existing.linkedTaskId,
            dailyDate: patch.dailyDate !== undefined ? patch.dailyDate : existing.dailyDate,
          },
          database
        )
        Object.assign(changes, links)
      }

      changes.updatedAt = nowISO()
      await database.notes.update(id, changes)
      return database.notes.get(id)
    }
  )
}

export async function deleteNote(id, targetDb = null) {
  const database = resolveDb(targetDb)
  const existing = await database.notes.get(id)
  if (!existing) throw fail(NOTE_ERROR_CODES.NOT_FOUND, 'Not bulunamadı.')
  await database.notes.delete(id)
}
