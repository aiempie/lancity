const GREEN_HUE = 145
const RED_HUE = 25

/** Color of the estimate point at `index` of `total`: green for the lowest, red for the highest, evenly spaced. */
export function estimatePointColor(index: number, total: number): string {
  const ratio = total > 1 ? Math.min(Math.max(index / (total - 1), 0), 1) : 0
  const hue = GREEN_HUE + (RED_HUE - GREEN_HUE) * ratio
  return `oklch(0.6 0.19 ${hue.toFixed(1)})`
}

/** Badge colors from one point color: text, a light fill and a border that read on light and dark themes. */
export function estimateBadgeStyle(color: string) {
  return {
    color,
    borderColor: `color-mix(in oklch, ${color} 45%, transparent)`,
    backgroundColor: `color-mix(in oklch, ${color} 15%, transparent)`
  }
}
