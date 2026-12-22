import { describe, expect, it } from 'vitest'
import {
  bringForward,
  clipboardElements,
  copyToClipboard,
  createElement,
  pastedElements,
  sendBackward,
  setGroup,
  sortElements,
} from './element-ops'

function board(order: number) {
  return {
    ...createElement({
      id: 'element-' + order,
      type: 'rectangle',
      box: { x: order, y: 0, width: 100, height: 80 },
    }),
    order,
  }
}

describe('element operations', () => {
  it('moves a selected element one layer forward and backward', () => {
    const elements = [board(10), board(20), board(30)]
    const forward = bringForward(elements, new Set(['element-10']))
    expect(forward).toEqual([
      { id: 'element-20', order: 10 },
      { id: 'element-10', order: 20 },
      { id: 'element-30', order: 30 },
    ])
    const reordered = elements.map((element) => ({
      ...element,
      order: forward!.find(({ id }) => id === element.id)!.order,
    }))
    expect(sortElements(reordered).map(({ id }) => id)).toEqual([
      'element-20',
      'element-10',
      'element-30',
    ])
    const backward = sendBackward(reordered, new Set(['element-10']))
    expect(backward?.find(({ id }) => id === 'element-10')?.order).toBe(10)
  })

  it('returns null when the selection cannot move', () => {
    const elements = [board(10), board(20)]
    expect(bringForward(elements, new Set(['element-20']))).toBeNull()
    expect(sendBackward(elements, new Set(['element-10']))).toBeNull()
    expect(bringForward(elements, new Set(['element-10']))).not.toBeNull()
  })

  it('groups and ungroups whole groups', () => {
    const elements = [board(10), board(20), board(30)]
    const grouped = setGroup(
      elements,
      new Set(['element-10', 'element-20']),
      'g1',
    )
    expect(grouped).toEqual([
      { id: 'element-10', groupId: 'g1' },
      { id: 'element-20', groupId: 'g1' },
    ])
    const withGroups = elements.map((element) => ({
      ...element,
      groupId: grouped.find(({ id }) => id === element.id)?.groupId ?? null,
    }))
    expect(setGroup(withGroups, new Set(['element-10']), null)).toEqual([
      { id: 'element-10', groupId: null },
      { id: 'element-20', groupId: null },
    ])
  })

  it('remaps ids and groups when pasting while keeping the clipboard intact', () => {
    const first = { ...board(10), groupId: 'old-group' }
    const second = { ...board(20), groupId: 'old-group' }
    copyToClipboard([first, second])
    const pasted = pastedElements(clipboardElements()!, 24)
    expect(pasted.map(({ id }) => id)).not.toContain(first.id)
    expect(new Set(pasted.map(({ groupId }) => groupId)).size).toBe(1)
    expect(pasted[0]?.groupId).not.toBe('old-group')
    expect(pasted[0]).toMatchObject({ x: first.x + 24, y: first.y + 24 })
    expect(clipboardElements()).toHaveLength(2)
  })
})
