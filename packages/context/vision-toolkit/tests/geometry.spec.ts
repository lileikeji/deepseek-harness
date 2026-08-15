import { describe, expect, it } from 'vitest'
import { clampBox, clampRegion, parseBoundingBox } from '../src/geometry.ts'

describe('parseBoundingBox', () => {
  it('parses the x1/y1/x2/y2 answer and rounds to integers', () => {
    expect(parseBoundingBox('x1: 1067, y1: 841, x2: 1108, y2: 881')).toEqual({ x1: 1067, y1: 841, x2: 1108, y2: 881 })
    expect(parseBoundingBox('[1, 2, 3, 4]')).toEqual({ x1: 1, y1: 2, x2: 3, y2: 4 })
  })

  it('parses negative coordinates', () => {
    expect(parseBoundingBox('-1, -2, 3, 4')).toEqual({ x1: -1, y1: -2, x2: 3, y2: 4 })
  })

  it('returns null without four numbers', () => {
    expect(parseBoundingBox('none')).toBeNull()
    expect(parseBoundingBox('1, 2, 3')).toBeNull()
    expect(parseBoundingBox('no digits here')).toBeNull()
  })
})

describe('clampBox', () => {
  it('clamps each edge into the image bounds', () => {
    expect(clampBox({ x1: -5, y1: -5, x2: 100, y2: 100 }, 20, 10)).toEqual({ x1: 0, y1: 0, x2: 20, y2: 10 })
  })

  it('preserves boxes already inside bounds', () => {
    expect(clampBox({ x1: 1, y1: 2, x2: 3, y2: 4 }, 10, 10)).toEqual({ x1: 1, y1: 2, x2: 3, y2: 4 })
  })
})

describe('clampRegion', () => {
  it('projects the clamped box to a sharp extract rectangle', () => {
    expect(clampRegion({ x1: 0, y1: 0, x2: 10, y2: 10 }, 5, 5)).toEqual({ left: 0, top: 0, width: 5, height: 5 })
    expect(clampRegion({ x1: -2, y1: -2, x2: 3, y2: 3 }, 4, 4)).toEqual({ left: 0, top: 0, width: 3, height: 3 })
  })

  it('yields an empty rectangle when the box is fully out of bounds', () => {
    expect(clampRegion({ x1: 10, y1: 10, x2: 20, y2: 20 }, 4, 4)).toEqual({ left: 4, top: 4, width: 0, height: 0 })
  })
})
