import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { firstFreeSpot, packUpLeft, stickyLayout, stickyLayoutChanges } from '../src/lib/sticky/layout'

const boxes = (cells: { i: string; x: number; y: number; w: number; h: number }[]) =>
  cells.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }))

describe('sticky layout', () => {
  it('finds the first free place, top to bottom then left to right', () => {
    assert.deepEqual(firstFreeSpot([], 3, 7), { x: 0, y: 0, w: 3, h: 7 })
    assert.deepEqual(firstFreeSpot([{ x: 0, y: 0, w: 3, h: 7 }], 3, 7), { x: 3, y: 0, w: 3, h: 7 })
    assert.deepEqual(firstFreeSpot([{ x: 0, y: 0, w: 12, h: 7 }], 3, 7), { x: 0, y: 7, w: 3, h: 7 })
    assert.deepEqual(firstFreeSpot([{ x: 0, y: 2, w: 12, h: 3 }], 3, 2), { x: 0, y: 0, w: 3, h: 2 })
  })

  it('keeps stored places and puts the other cards in the gaps', () => {
    const layout = stickyLayout([
      { id: 1, box: null },
      { id: 2, box: { x: 0, y: 0, w: 4, h: 7 } },
      { id: 3, box: { w: 5, h: 11 } }
    ])
    assert.deepEqual(boxes(layout), [
      { i: '1', x: 4, y: 0, w: 3, h: 7 },
      { i: '2', x: 0, y: 0, w: 4, h: 7 },
      { i: '3', x: 7, y: 0, w: 5, h: 11 }
    ])
  })

  it('moves a stored card that overlaps an earlier one or leaves the grid', () => {
    const layout = stickyLayout([
      { id: 1, box: { x: 0, y: 0, w: 3, h: 7 } },
      { id: 2, box: { x: 1, y: 1, w: 3, h: 7 } },
      { id: 3, box: { x: 11, y: 0, w: 3, h: 7 } }
    ])
    assert.deepEqual(boxes(layout), [
      { i: '1', x: 0, y: 0, w: 3, h: 7 },
      { i: '2', x: 3, y: 0, w: 3, h: 7 },
      { i: '3', x: 6, y: 0, w: 3, h: 7 }
    ])
  })

  it('saves only the cards whose box or reading order changed', () => {
    const saved = new Map([
      [1, { x: 0, y: 0, w: 3, h: 7, sortOrder: 20_000 }],
      [2, { x: 3, y: 0, w: 3, h: 7, sortOrder: 10_000 }]
    ])
    assert.deepEqual(
      stickyLayoutChanges(
        [
          { i: '1', x: 0, y: 0, w: 3, h: 7 },
          { i: '2', x: 3, y: 0, w: 3, h: 7 }
        ],
        saved
      ),
      []
    )
    // Card 2 dragged under card 1: it now reads second still, but its place changed.
    assert.deepEqual(
      stickyLayoutChanges(
        [
          { i: '1', x: 0, y: 0, w: 3, h: 7 },
          { i: '2', x: 0, y: 7, w: 4, h: 7 }
        ],
        saved
      ),
      [{ id: 2, x: 0, y: 7, w: 4, h: 7, sort_order: 10_000 }]
    )
    // Card 2 moved above card 1: both reading orders change.
    assert.deepEqual(
      stickyLayoutChanges(
        [
          { i: '1', x: 0, y: 7, w: 3, h: 7 },
          { i: '2', x: 3, y: 0, w: 3, h: 7 }
        ],
        saved
      ),
      [
        { id: 2, x: 3, y: 0, w: 3, h: 7, sort_order: 20_000 },
        { id: 1, x: 0, y: 7, w: 3, h: 7, sort_order: 10_000 }
      ]
    )
  })
})

describe('packUpLeft', () => {
  const card = (i: string, x: number, y: number, w = 3, h = 7) => ({ i, x, y, w, h })

  it('keeps a card dragged under another and slides the cards on its right over', () => {
    // a b c in a row; b is dragged under a.
    const packed = packUpLeft([card('a', 0, 0), card('b', 0, 7), card('c', 6, 0, 6, 17)], 12)
    assert.deepEqual(boxes(packed), [card('a', 0, 0), card('b', 0, 7), card('c', 3, 0, 6, 17)])
  })

  it('floats a card up into an empty row and moves an overlapped card below the one it overlaps', () => {
    assert.deepEqual(boxes(packUpLeft([card('a', 4, 20)], 12)), [card('a', 0, 0)])
    // a grew over b: b moves to the right of a while the row has room, else below a.
    assert.deepEqual(boxes(packUpLeft([card('a', 0, 0, 5, 9), card('b', 3, 0)], 12)), [
      card('a', 0, 0, 5, 9),
      card('b', 5, 0)
    ])
    assert.deepEqual(boxes(packUpLeft([card('a', 0, 0, 10, 9), card('b', 3, 0)], 12)), [
      card('a', 0, 0, 10, 9),
      card('b', 0, 9)
    ])
  })

  it('keeps other fields and static cards', () => {
    const packed = packUpLeft(
      [
        { ...card('s', 0, 0), static: true },
        { ...card('a', 0, 3), minW: 2 }
      ],
      12
    )
    assert.deepEqual(packed, [
      { ...card('s', 0, 0), static: true },
      { ...card('a', 3, 0), minW: 2 }
    ])
  })
})

describe('pinned stickies', () => {
  it('are static and keep their place before other stored cards', () => {
    const layout = stickyLayout([
      { id: 1, box: { x: 0, y: 0, w: 3, h: 7 } },
      { id: 2, box: { x: 1, y: 0, w: 3, h: 7 }, pinned: true }
    ])
    assert.deepEqual(
      layout.map(({ i, x, y, static: fixed }) => ({ i, x, y, fixed })),
      [
        { i: '1', x: 4, y: 0, fixed: false },
        { i: '2', x: 1, y: 0, fixed: true }
      ]
    )
  })
})
