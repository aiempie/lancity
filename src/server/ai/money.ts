/**
 * Fixed-point USD without floats (ported from docu-route): prices have 8 decimal places, budgets 2, and costs are
 * stored as integers in picodollars (USD × 10^12) so SQLite can sum them exactly.
 */
export const PRICE_SCALE = 8
export const COST_SCALE = 12

/** Decimal string to integer units at `scale` places. Throws on a bad value or on precision that would be lost. */
export function decimalUnits(value: string, scale: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error('Invalid decimal')
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) throw new Error('Decimal precision exceeded')
  return BigInt(whole) * BigInt(10) ** BigInt(scale) + BigInt(fraction.slice(0, scale).padEnd(scale, '0') || '0')
}

/** Integer units at `scale` places to a decimal string, trailing zeros kept to `minFraction` places. */
export function unitsDecimal(value: bigint, scale: number, minFraction = 2): string {
  if (value < BigInt(0)) throw new Error('Negative amount')
  const digits = value.toString().padStart(scale + 1, '0')
  const whole = digits.slice(0, -scale)
  const fraction = digits.slice(-scale).replace(/0+$/, '').padEnd(minFraction, '0')
  return fraction ? `${whole}.${fraction}` : whole
}

/** Picodollars (as stored) to a USD decimal string. */
export const picoToUsd = (pico: number | bigint) => unitsDecimal(BigInt(pico), COST_SCALE)
/** A budget such as "12.50" to picodollars. */
export const usdToPico = (usd: string) => decimalUnits(usd, COST_SCALE)

/** A catalog number (USD per million tokens, possibly in exponent form) to an 8-place price string. */
export function catalogPrice(raw: number | undefined): string | undefined {
  if (raw === undefined) return undefined
  if (!Number.isFinite(raw) || raw < 0) throw new Error('Invalid catalog price')
  const [mantissa, exponent = '0'] = raw.toString().toLowerCase().split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const digits = whole + fraction
  const point = whole.length + Number(exponent)
  const expanded =
    point <= 0
      ? `0.${'0'.repeat(-point)}${digits}`
      : point >= digits.length
        ? digits.padEnd(point, '0')
        : `${digits.slice(0, point)}.${digits.slice(point)}`
  const [integer, decimals = ''] = expanded.split('.')
  const scaled = decimalUnits(`${integer}.${decimals.slice(0, PRICE_SCALE).padEnd(PRICE_SCALE, '0')}`, PRICE_SCALE)
  const rounded = scaled + (Number(decimals[PRICE_SCALE] ?? '0') >= 5 ? BigInt(1) : BigInt(0))
  return unitsDecimal(rounded, PRICE_SCALE, 0)
}
