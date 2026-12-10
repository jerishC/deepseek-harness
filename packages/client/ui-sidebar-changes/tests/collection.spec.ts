/**
 * The fold that turns one conversation's Turn data into its changed-file list.
 *
 * What is asserted is the vocabulary the window depends on: first-seen order,
 * one row per path however many Turns touched it, the first and last Turn kept
 * apart, deliveries layered onto rows that writes already created (and rows of
 * their own when they did not), and the path arithmetic that turns a
 * tool-spelled path into something the workspace endpoints accept.
 */
import { describe, expect, it } from 'vitest'
import type { ConversationSnapshot, ConversationTimelineSnapshot, TurnLocation } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { DeliverablesTurnData } from '@deepseek-ai/dsh-client-ui-deliverables/client'
import { absolutePathOf, changedFilesOf } from '../src/client/collection.ts'

/** A Turn whose only business value is the deliverables data given here. */
function turn(number: number, data: DeliverablesTurnData | undefined): TurnLocation {
  return {
    turn: number,
    start: undefined,
    end: undefined,
    status: 'closed',
    steps: [],
    data: {
      get: () => data as never,
      source: () => ({ getSnapshot: () => data as never, subscribe: () => () => {} }),
    },
  }
}

/** A Conversation snapshot whose chat target carries the given Turns. */
function conversation(turns: readonly TurnLocation[]): ConversationSnapshot {
  const timeline: ConversationTimelineSnapshot = {
    turnOrder: turns.map(item => item.turn),
    turns: new Map(turns.map(item => [item.turn, item])),
  }
  const chat = { timeline }
  return {
    views: { get: () => chat as never },
    activeTargets: new Set(),
  }
}

describe('changedFilesOf', () => {
  it('lists every produced path in first-seen order, once, across Turns', () => {
    const files = changedFilesOf(conversation([
      turn(1, { produced: [{ seq: 4, path: 'src/a.ts' }, { seq: 6, path: 'src/b.ts' }] }),
      turn(2, { produced: [{ seq: 9, path: 'src/b.ts' }, { seq: 11, path: 'README.md' }] }),
    ]))
    expect(files.map(file => file.path)).toEqual(['src/a.ts', 'src/b.ts', 'README.md'])
    expect(files.map(file => [file.firstTurn, file.lastTurn])).toEqual([[1, 1], [1, 2], [2, 2]])
  })

  it('reads the timeline order, not array order, so the list follows the conversation', () => {
    const files = changedFilesOf(conversation([
      turn(1, { produced: [{ seq: 1, path: 'first.txt' }] }),
      turn(2, { produced: [{ seq: 2, path: 'second.txt' }] }),
    ]))
    expect(files.map(file => file.path)).toEqual(['first.txt', 'second.txt'])
  })

  it('skips Turns whose Definition published nothing', () => {
    const files = changedFilesOf(conversation([
      turn(1, undefined),
      turn(2, { produced: [{ seq: 3, path: 'only.txt' }] }),
    ]))
    expect(files.map(file => file.path)).toEqual(['only.txt'])
    expect(files[0]?.firstTurn).toBe(2)
  })

  it('keeps a delivery on the row a write already created, without extending its last Turn', () => {
    const files = changedFilesOf(conversation([
      turn(1, {
        produced: [{ seq: 4, path: 'out/report.html' }],
        presented: [{ seq: 8, index: 0, path: 'out/report.html', description: 'the report' }],
      }),
      turn(2, { produced: [] }),
    ]))
    expect(files).toHaveLength(1)
    expect(files[0]?.firstTurn).toBe(1)
    expect(files[0]?.lastTurn).toBe(1)
    expect(files[0]?.presented).toMatchObject({ path: 'out/report.html', seq: 8, index: 0, description: 'the report' })
  })

  it('lists a delivered path that no write produced, so a present-only conversation still fills the window', () => {
    const files = changedFilesOf(conversation([
      turn(1, {
        produced: [],
        presented: [{ seq: 5, index: 1, path: 'from-bash.csv' }],
      }),
    ]))
    expect(files.map(file => file.path)).toEqual(['from-bash.csv'])
    expect(files[0]?.firstTurn).toBe(1)
    expect(files[0]?.presented).toMatchObject({ seq: 5, index: 1 })
  })

  it('is empty without a conversation, a chat target, or any deliverables', () => {
    expect(changedFilesOf(undefined)).toEqual([])
    expect(changedFilesOf({ views: { get: () => undefined }, activeTargets: new Set() })).toEqual([])
    expect(changedFilesOf(conversation([turn(1, undefined)]))).toEqual([])
  })
})

describe('absolutePathOf', () => {
  it('joins a relative tool path onto the workspace root', () => {
    expect(absolutePathOf('/work/app', 'src/a.ts')).toBe('/work/app/src/a.ts')
    expect(absolutePathOf('/work/app/', './src/a.ts')).toBe('/work/app/src/a.ts')
  })

  it('leaves a path that is already absolute alone', () => {
    expect(absolutePathOf('/work/app', '/etc/hosts')).toBe('/etc/hosts')
    expect(absolutePathOf('/work/app', 'C:\\work\\a.ts')).toBe('C:\\work\\a.ts')
    expect(absolutePathOf('C:\\work', 'C:/work/a.ts')).toBe('C:/work/a.ts')
    expect(absolutePathOf('/work/app', '\\\\server\\share\\a.ts')).toBe('\\\\server\\share\\a.ts')
  })

  it('keeps a Windows root free of doubled separators', () => {
    expect(absolutePathOf('C:\\work\\', 'src\\a.ts')).toBe('C:\\work/src\\a.ts')
  })
})
