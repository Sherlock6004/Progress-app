// Saf hesaplama modülü: veritabanı, React veya tarih bilgisi içermez.
// Aynı girdi her zaman aynı çıktıyı verir, bu yüzden test etmesi kolaydır.

export const MIN_WEIGHT = 0.1
export const MAX_WEIGHT = 1000

// Herhangi bir değeri 0-100 arasında tam sayıya çevirir. Geçersizse 0 döner.
export function normalizeProgress(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, Math.round(n)))
}

// Ağırlık kuralı: sonlu bir sayı ve en az MIN_WEIGHT (0 ve negatif yasak).
export function isValidWeight(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= MIN_WEIGHT && n <= MAX_WEIGHT
}

/**
 * Ana görevin yüzdesini alt görevlerden hesaplar.
 *
 * - Alt görev yoksa: 0 (manuel yüzde yok).
 * - Eşit mod (useCustomWeights !== true): her alt görevin ağırlığı 1.
 * - Özel mod (useCustomWeights === true): subtask.weight kullanılır.
 * - Silinmiş (isDeleted) alt görevler yok sayılır.
 * - Geçersiz ağırlık (<= 0, NaN) toplama katılmaz; toplam ağırlık <= 0 ise 0 döner.
 *
 * Formül: Math.round( Σ(progress × weight) / Σ(weight) )
 */
export function calculateTaskProgress(subtasks, useCustomWeights) {
  if (!Array.isArray(subtasks)) return 0

  let weightedSum = 0
  let totalWeight = 0

  for (const subtask of subtasks) {
    if (!subtask || subtask.isDeleted) continue

    const weight = useCustomWeights === true ? Number(subtask.weight) : 1
    if (!Number.isFinite(weight) || weight <= 0) continue

    weightedSum += normalizeProgress(subtask.progress) * weight
    totalWeight += weight
  }

  if (totalWeight <= 0) return 0
  return normalizeProgress(weightedSum / totalWeight)
}
