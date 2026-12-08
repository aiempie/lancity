import { STICKY_GRID, type StickyBox } from '@/types/issue/view-schema'

// Layout of the stickies page on a grid of `STICKY_GRID.cols` columns, in the `{ i, x, y, w, h }` shape of
// react-grid-layout. Stored boxes are kept; cards without one (new, or from upstream) go to the first free place.

export type StickyCell = StickyBox & { i: string; minW: number; minH: number; maxH: number; static: boolean }

const overlaps = (a: StickyBox, b: StickyBox) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(Math.round(value), min), max)

/** The first place, top to bottom then left to right, where a `w` × `h` card does not overlap any card placed. */
export function firstFreeSpot(placed: StickyBox[], w: number, h: number, cols: number = STICKY_GRID.cols) {
  const width = Math.min(w, cols)
  const bottom = placed.reduce((max, box) => Math.max(max, box.y + box.h), 0)
  for (let y = 0; y <= bottom; y++)
    for (let x = 0; x + width <= cols; x++) {
      const box = { x, y, w: width, h }
      if (!placed.some(other => overlaps(box, other))) return box
    }
  return { x: 0, y: bottom, w: width, h }
}

/**
 * Grid items for the stickies, in the order given (highest sort order first). A stored box keeps its place when it
 * fits the grid and does not overlap a card placed before it (pinned cards first); any other card takes the first
 * free place. A pinned card is `static`: it cannot be dragged or resized, and other cards flow around it.
 */
export function stickyLayout(
  stickies: { id: number; box: Partial<StickyBox> | null; pinned?: boolean }[],
  cols: number = STICKY_GRID.cols
): StickyCell[] {
  const sizeOf = (box: Partial<StickyBox> | null) => ({
    w: clamp(box?.w ?? STICKY_GRID.w, Math.min(STICKY_GRID.minW, cols), cols),
    h: clamp(box?.h ?? STICKY_GRID.h, STICKY_GRID.minH, STICKY_GRID.maxH)
  })
  const placed: StickyBox[] = []
  const cells = new Map<number, StickyBox>()
  // Stored places first, pinned ones before the others, so a card without one never takes the place of a card that
  // has it.
  const byPin = [...stickies].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
  for (const sticky of byPin) {
    const { x, y } = sticky.box ?? {}
    if (x == null || y == null) continue
    const box = { x: clamp(x, 0, cols - 1), y: clamp(y, 0, STICKY_GRID.maxY), ...sizeOf(sticky.box) }
    box.w = Math.min(box.w, cols - box.x)
    if (box.w < Math.min(STICKY_GRID.minW, cols) || placed.some(other => overlaps(box, other))) continue
    placed.push(box)
    cells.set(sticky.id, box)
  }
  for (const sticky of stickies) {
    if (cells.has(sticky.id)) continue
    const { w, h } = sizeOf(sticky.box)
    const box = firstFreeSpot(placed, w, h, cols)
    placed.push(box)
    cells.set(sticky.id, box)
  }
  return stickies.map(sticky => ({
    i: String(sticky.id),
    ...cells.get(sticky.id)!,
    minW: Math.min(STICKY_GRID.minW, cols),
    minH: STICKY_GRID.minH,
    maxH: STICKY_GRID.maxH,
    static: Boolean(sticky.pinned)
  }))
}

/**
 * What to save after the layout changed: every card whose box or reading order moved. Reading order is top to
 * bottom, then left to right, and becomes upstream's sort order (highest first), so other lists show the same order.
 */
export function stickyLayoutChanges(
  layout: readonly (StickyBox & { i: string })[],
  saved: Map<number, StickyBox & { sortOrder: number }>
) {
  const reading = [...layout].sort((a, b) => a.y - b.y || a.x - b.x)
  return reading.flatMap((cell, index) => {
    const id = Number(cell.i)
    const next = { id, x: cell.x, y: cell.y, w: cell.w, h: cell.h, sort_order: (reading.length - index) * 10_000 }
    const before = saved.get(id)
    const same =
      before &&
      before.x === next.x &&
      before.y === next.y &&
      before.w === next.w &&
      before.h === next.h &&
      before.sortOrder === next.sort_order
    return same ? [] : [next]
  })
}

/**
 * Pack the cards up, then left, as far as each can go without overlapping a card packed before it (top to bottom,
 * then left to right). A card dragged under another stays there, and the cards beside the place it left slide over to
 * fill it. A card that overlaps one packed before it (a card next to it grew) first moves out of the way: to its
 * right when the row has room, else below it. Other fields of each item are kept.
 */
export function packUpLeft<T extends StickyBox & { static?: boolean }>(layout: readonly T[], cols: number): T[] {
  const placed: StickyBox[] = layout.filter(item => item.static)
  const result = new Map<T, T>(layout.filter(item => item.static).map(item => [item, item]))
  const order = layout.filter(item => !item.static).sort((a, b) => a.y - b.y || a.x - b.x)
  const hits = (box: StickyBox) => placed.find(other => overlaps(box, other))
  for (const item of order) {
    const box = { ...item, w: Math.min(item.w, cols), x: Math.max(0, Math.min(item.x, cols - Math.min(item.w, cols))) }
    box.y = Math.max(0, box.y)
    // Out of the way of a card it overlaps: to the right of it when the row has room, else below it.
    const startX = box.x
    for (let hit = hits(box); hit; hit = hits(box)) {
      if (hit.x + hit.w + box.w <= cols) box.x = hit.x + hit.w
      else {
        box.y = hit.y + hit.h
        box.x = startX
      }
    }
    for (let moved = true; moved;) {
      moved = false
      while (box.y > 0 && !hits({ ...box, y: box.y - 1 })) {
        box.y -= 1
        moved = true
      }
      while (box.x > 0 && !hits({ ...box, x: box.x - 1 })) {
        box.x -= 1
        moved = true
      }
    }
    placed.push(box)
    result.set(item, box)
  }
  return layout.map(item => result.get(item)!)
}
