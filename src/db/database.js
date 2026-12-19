import Dexie from 'dexie'

/* ---------- Yardımcılar ---------- */

// crypto.randomUUID() sadece "güvenli bağlamda" (https veya localhost) vardır.
// Telefondan http://192.168.x.x ile test edersen undefined olur, bu yüzden yedek var.
export function newId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export const nowISO = () => new Date().toISOString()

// Her senkronize edilebilir kayıtta bulunan ortak alanları ekler.
export function withMeta(record) {
  return {
    id: newId(),
    updatedAt: nowISO(),
    revision: 1,
    isDeleted: false,
    ...record,
  }
}

/* ---------- Sistem kategorileri ---------- */

// Sistem kategorilerinin DEĞİŞMEZ kimlikleri. Kod, kategoriyi görünen adından
// (name) değil bu anahtardan bulur; ad ileride değişse ya da çevrilse bile eşleşme bozulmaz.
export const SYSTEM_CATEGORY_KEYS = Object.freeze({
  UNIVERSITY: 'university',
  SOFTWARE: 'software',
  LANGUAGES: 'languages',
  ELECTRONICS: 'electronics',
  PERSONAL_GROWTH: 'personal-growth',
  SPORTS: 'sports',
  BOOKS: 'books',
})

const DEFAULT_CATEGORIES = [
  { name: 'Üniversite', color: '#2563eb', systemKey: SYSTEM_CATEGORY_KEYS.UNIVERSITY },
  { name: 'Yazılım', color: '#059669', systemKey: SYSTEM_CATEGORY_KEYS.SOFTWARE },
  { name: 'Yabancı Diller', color: '#d97706', systemKey: SYSTEM_CATEGORY_KEYS.LANGUAGES },
  { name: 'Elektronik', color: '#7c3aed', systemKey: SYSTEM_CATEGORY_KEYS.ELECTRONICS },
  { name: 'Kişisel Gelişim', color: '#0d9488', systemKey: SYSTEM_CATEGORY_KEYS.PERSONAL_GROWTH },
  { name: 'Spor', color: '#dc2626', systemKey: SYSTEM_CATEGORY_KEYS.SPORTS },
  { name: 'Kitaplar ve Okuma', color: '#4f46e5', systemKey: SYSTEM_CATEGORY_KEYS.BOOKS },
]

const SYSTEM_KEY_BY_DEFAULT_NAME = Object.fromEntries(
  DEFAULT_CATEGORIES.map((c) => [c.name, c.systemKey])
)

// Sürüm 1'de oluşmuş (systemKey'i olmayan) bir sistem kategorisi için eklenecek
// alanları döndürür; yapılacak bir şey yoksa null döner. Saf fonksiyondur.
// Ada bakma işi YALNIZCA bu tek seferlik taşıma sırasında yapılır.
export function systemKeyMigration(category) {
  if (!category.isSystem || category.systemKey) return null
  const systemKey = SYSTEM_KEY_BY_DEFAULT_NAME[category.name]
  if (!systemKey) return null
  return {
    systemKey,
    updatedAt: nowISO(),
    revision: (category.revision ?? 0) + 1,
  }
}

/* ---------- Şema ---------- */

export const db = new Dexie('ProgressDB')

// Sürüm 1: değiştirilmedi.
db.version(1).stores({
  categories: 'id, name, color, isSystem, updatedAt, revision, isDeleted',
  tasks:
    'id, categoryId, title, type, status, progress, useCustomWeights, createdAt, updatedAt, revision, completedAt, isDeleted',
  subtasks: 'id, taskId, title, progress, weight, order, updatedAt, revision, isDeleted',
  progressLogs: 'id, taskId, categoryId, previousProgress, newProgress, recordedAt',
  activityLogs: 'date, actionCount, updatedAt',
})

// Sürüm 2: yalnızca categories tablosuna "systemKey" indeksi eklendi (diğer tablolar
// aynen sürüm 1'den devam eder). Kullanıcının mevcut verisi silinmez: upgrade(),
// eski sistem kategorilerine anahtarlarını tek seferlik yazar.
// Sıfırdan oluşan veritabanlarında upgrade çalışmaz; orada "populate" anahtarları yazar.
db.version(2)
  .stores({
    categories: 'id, name, color, isSystem, systemKey, updatedAt, revision, isDeleted',
  })
  .upgrade((tx) =>
    tx
      .table('categories')
      .toCollection()
      .modify((category) => {
        const changes = systemKeyMigration(category)
        if (changes) Object.assign(category, changes)
      })
  )

// Sürüm 3: yalnızca eklemeli "takingActions" tablosu eklendi (Harekete Geçme kayıtları).
// Mevcut 5 tablo aynen sürüm 2'den devam eder; hiçbir kullanıcı verisi değişmez veya silinmez.
db.version(3).stores({
  takingActions: 'id, actionDate, categoryId, createdAt, updatedAt, revision, isDeleted',
})

// Sürüm 4 (PROGRESS 2.0): tamamen eklemeli kişisel yaşam yönetimi tabloları.
// Mevcut 6 tablodaki kullanıcı verileri korunur; tasks ve takingActions tablolarına
// yalnızca isteğe bağlı (nullable) hedef/proje bağlantı indeksleri eklenir.
db.version(4).stores({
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
})

/* ---------- Varsayılan kategoriler ---------- */

// "populate" olayı Dexie'de veritabanı İLK KEZ oluşturulurken tam bir kez çalışır.
// Aynı işlemin (transaction) içinde olduğu için yarım kalmış tohumlama olmaz.
db.on('populate', (tx) => {
  tx.table('categories').bulkAdd(
    DEFAULT_CATEGORIES.map((c) => withMeta({ ...c, isSystem: true }))
  )
})
