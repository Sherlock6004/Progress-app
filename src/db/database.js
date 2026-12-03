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

/* ---------- Şema ---------- */

export const db = new Dexie('ProgressDB')

db.version(1).stores({
  categories: 'id, name, color, isSystem, updatedAt, revision, isDeleted',
  tasks:
    'id, categoryId, title, type, status, progress, useCustomWeights, createdAt, updatedAt, revision, completedAt, isDeleted',
  subtasks: 'id, taskId, title, progress, weight, order, updatedAt, revision, isDeleted',
  progressLogs: 'id, taskId, categoryId, previousProgress, newProgress, recordedAt',
  activityLogs: 'date, actionCount, updatedAt',
})

/* ---------- Varsayılan kategoriler ---------- */

const DEFAULT_CATEGORIES = [
  { name: 'Üniversite', color: '#2563eb' },
  { name: 'Yazılım', color: '#059669' },
  { name: 'Yabancı Diller', color: '#d97706' },
  { name: 'Elektronik', color: '#7c3aed' },
  { name: 'Kişisel Gelişim', color: '#0d9488' },
  { name: 'Spor', color: '#dc2626' },
  { name: 'Kitaplar ve Okuma', color: '#4f46e5' },
]

// "populate" olayı Dexie'de veritabanı İLK KEZ oluşturulurken tam bir kez çalışır.
// Aynı işlemin (transaction) içinde olduğu için yarım kalmış tohumlama olmaz.
db.on('populate', (tx) => {
  tx.table('categories').bulkAdd(
    DEFAULT_CATEGORIES.map((c) =>
      withMeta({ ...c, isSystem: true })
    )
  )
})