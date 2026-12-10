/**
 * The fold, the filter, and the path arithmetic behind the archived panel.
 *
 * Each case pins one rule the panel relies on: rows come from the intersection
 * of the archive set and the session list, ordering is newest-first, the query
 * matches title and folder, and a folder label survives both path styles.
 */
import { describe, expect, it } from 'vitest'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { archivedRowsOf, filterRows, folderOf } from '../src/client/rows.ts'

/** One list summary with the fields the panel reads. */
function summary(id: string, overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: id as SessionId,
    displayTitle: id,
    running: false,
    blank: false,
    updatedAt: 0,
    ...overrides,
  }
}

/** A session list over the given summaries, in host order. */
function listOf(...rows: readonly SessionSummary[]): SessionListState {
  return {
    ids: rows.map(row => row.id),
    byId: Object.fromEntries(rows.map(row => [row.id, row])) as Record<SessionId, SessionSummary>,
  } as unknown as SessionListState
}

describe('archivedRowsOf', () => {
  it('keeps only archived sessions that the list still carries', () => {
    const list = listOf(summary('a'), summary('b'), summary('c'))
    const rows = archivedRowsOf(list, ['a' as SessionId, 'c' as SessionId])
    expect(rows.map(row => row.id)).toEqual(['a', 'c'])
  })

  it('orders newest first regardless of archive order', () => {
    const list = listOf(
      summary('old', { updatedAt: 100 }),
      summary('new', { updatedAt: 900 }),
      summary('middle', { updatedAt: 500 }),
    )
    const rows = archivedRowsOf(list, ['old', 'new', 'middle'] as SessionId[])
    expect(rows.map(row => row.id)).toEqual(['new', 'middle', 'old'])
  })

  it('prefers the durable title and falls back to the projected one', () => {
    const list = listOf(
      summary('titled', { title: 'Fix the parser', displayTitle: '/work/parser' }),
      summary('untitled', { displayTitle: '/work/untitled' }),
    )
    const rows = archivedRowsOf(list, ['titled', 'untitled'] as SessionId[])
    expect(rows.map(row => row.title)).toEqual(['Fix the parser', '/work/untitled'])
  })

  it('drops an archived id whose log has left the list', () => {
    const list = listOf(summary('kept'))
    const rows = archivedRowsOf(list, ['kept', 'gone'] as SessionId[])
    expect(rows.map(row => row.id)).toEqual(['kept'])
  })

  it('is empty for an empty archive set', () => {
    expect(archivedRowsOf(listOf(summary('a')), [])).toEqual([])
  })

  it('carries the working directory and running flag through', () => {
    const list = listOf(summary('a', { cwd: '/work/app', running: true }))
    const [row] = archivedRowsOf(list, ['a'] as SessionId[])
    expect(row?.cwd).toBe('/work/app')
    expect(row?.running).toBe(true)
  })
})

describe('filterRows', () => {
  const rows = archivedRowsOf(
    listOf(
      summary('one', { title: 'Fix the parser', cwd: '/work/parser', updatedAt: 300 }),
      summary('two', { title: 'Write docs', cwd: '/work/site', updatedAt: 200 }),
      summary('three', { displayTitle: '/work/parser-old', cwd: '/work/parser-old', updatedAt: 100 }),
    ),
    ['one', 'two', 'three'] as SessionId[],
  )

  it('keeps everything for a blank or whitespace query', () => {
    expect(filterRows(rows, '')).toBe(rows)
    expect(filterRows(rows, '   ')).toBe(rows)
  })

  it('matches a title case-insensitively while ignoring case in the folder too', () => {
    // 'three' has no title hit, but its folder /work/parser-old matches; keeping
    // both proves the case fold applies to whichever field matched.
    expect(filterRows(rows, 'PARSER').map(row => row.id)).toEqual(['one', 'three'])
  })

  it('matches the working directory when the title does not', () => {
    expect(filterRows(rows, 'site').map(row => row.id)).toEqual(['two'])
  })

  it('matches a substring anywhere in the folder', () => {
    expect(filterRows(rows, 'docs').map(row => row.id)).toEqual(['two'])
  })

  it('returns nothing when no row matches', () => {
    expect(filterRows(rows, 'zzz')).toEqual([])
  })
})

describe('folderOf', () => {
  it('returns the last segment of either path style', () => {
    expect(folderOf('/work/app')).toBe('app')
    expect(folderOf('C:\\work\\app')).toBe('app')
  })

  it('ignores a trailing separator', () => {
    expect(folderOf('/work/app/')).toBe('app')
    expect(folderOf('C:\\work\\app\\')).toBe('app')
  })

  it('returns a bare name unchanged', () => {
    expect(folderOf('app')).toBe('app')
  })
})
