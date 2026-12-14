import { AI_CHART_COLORS, type AiChartColor } from '@/types/ai/schema'

const cssColor = (name: AiChartColor) => `var(--ai-chart-${name})`

/**
 * Colors for `count` items: the ones the model chose, and for the rest the palette in turn, skipping colors already
 * taken (gray only when asked for, it reads as "other").
 */
export function chartColors(chosen: (AiChartColor | undefined)[], count: number) {
  const taken = new Set(chosen.filter(Boolean))
  const free = AI_CHART_COLORS.filter(name => name !== 'gray' && !taken.has(name))
  const rotation = free.length ? free : AI_CHART_COLORS.filter(name => name !== 'gray')
  let next = 0
  return Array.from({ length: count }, (_, index) => cssColor(chosen[index] ?? rotation[next++ % rotation.length]))
}
