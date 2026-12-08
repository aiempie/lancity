import type { EstimateType } from '@/types/issue/view-schema'

/**
 * Upstream `convertMinutesToHoursMinutesString` for `time` estimates: 150 → "2h 30m", 60 → "1h", 45 → "45m". The
 * value is returned unchanged when it is not a whole number of minutes.
 */
export function formatEstimateMinutes(value: string | number): string {
  const minutes = Number(value)
  if (!Number.isInteger(minutes) || minutes < 0) return String(value)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours ? `${hours}h` : '', rest ? `${rest}m` : ''].filter(Boolean).join(' ') || '0m'
}

/** How an estimate point reads: minutes become "2h 30m" for a time estimate, other values show as stored. */
export function formatEstimateValue(type: EstimateType | string | null | undefined, value: string): string {
  return type === 'time' ? formatEstimateMinutes(value) : value
}

/** Why an estimate value is refused, as in upstream's estimate form (its `validation` messages). */
export type EstimateValueError = 'empty' | 'length' | 'numeric' | 'time' | 'character' | 'duplicate'

const DECIMAL = /^ *(?:[0-9]+\.?[0-9]*|\.[0-9]+) *$/
const MAX_LENGTH = 20

/**
 * Upstream's rules for one value of an estimate: points are numbers above 0; time values are whole minutes above 0;
 * categories are text that is not a number, up to 20 characters. No two values may be equal (numbers compare as
 * numbers, categories as trimmed text). `others` are the other values of the same estimate.
 */
export function estimateValueError(
  type: EstimateType,
  value: string,
  others: readonly string[]
): EstimateValueError | null {
  const text = value.trim()
  if (!text) return 'empty'
  if (value.length > MAX_LENGTH) return 'length'
  if (type === 'points' && !(DECIMAL.test(value) && Number(text) > 0)) return 'numeric'
  if (type === 'time' && !(/^[0-9]+$/.test(text) && Number(text) > 0)) return 'time'
  if (type === 'categories' && !Number.isNaN(Number(text))) return 'character'
  const same = (other: string) =>
    type === 'categories' ? other.trim() === text : other.trim() !== '' && Number(other) === Number(text)
  return others.some(same) ? 'duplicate' : null
}

/** The first problem of a list of values, each checked against the others. */
export function estimateValuesError(type: EstimateType, values: readonly string[]): EstimateValueError | null {
  for (const [index, value] of values.entries()) {
    const error = estimateValueError(
      type,
      value,
      values.filter((_, at) => at !== index)
    )
    if (error) return error
  }
  return null
}
