// @vitest-environment jsdom
/**
 * The archived panel as a reader meets it: rows, the search field, the
 * right-click menu, and what the panel says when there is nothing to show.
 *
 * The panel's whole correctness claim is that a row is a conversation the
 * archive set still holds, and that restoring it is one action away. Each case
 * pins one part of that claim, including the two failure shapes a reader will
 * actually hit: a Host that rejects the restore, and a query that matches
 * nothing.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useSyncExternalStore, createElement, type ComponentType } from 'react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionListState, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createArchivedPanel } from '../src/client/ArchivedPanel.tsx'
import type { ArchivedPanelHost } from '../src/client/ArchivedPanel.tsx'
import { apply } from '../src/client/index.ts'
import { zh } from '../src/client/locales.ts'

afterEach(() => { cleanup() })

/** Build a mutable source and the selector hook over it. */
function source<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (next: T) => {
      value = next
      for (const listener of listeners) listener()
    },
  }
}

/** One session summary with the fields the panel reads. */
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

/** A list snapshot over the given summaries. */
function listingOf(...rows: readonly SessionSummary[]): SessionListState {
  return {
    ids: rows.map(row => row.id),
    byId: Object.fromEntries(rows.map(row => [row.id, row])),
  } as unknown as SessionListState
}

/**
 * Mount the panel over a real archive source and a real session list.
 * @param options - the archive set, the summaries, and optional command stubs.
 * @returns the render result plus the handles a case needs to steer the panel.
 */
function bench(options: {
  archived: readonly string[]
  sessions: readonly SessionSummary[]
  restore?: ArchivedPanelHost['restore']
  open?: ArchivedPanelHost['open']
}) {
  const archived = source(options.archived as readonly SessionId[])
  const list = source(listingOf(...options.sessions))
  const restore = vi.fn(options.restore ?? (async (sessionId: SessionId) => {
    archived.set(archived.getSnapshot().filter(id => id !== sessionId))
  }))
  const open = vi.fn(options.open ?? (() => {}))
  const Panel = createArchivedPanel({
    useArchived: (select) => {
      const ids = useSyncExternalStore(archived.subscribe, archived.getSnapshot)
      return select(ids)
    },
    restore: restore,
    open: open,
  })
  const t = makeTranslate(zh)
  const view = render(<Panel useSessions={select => useSyncExternalStore(list.subscribe, () => select(list.getSnapshot()))} t={t} />)
  return { view, archived, list, restore, open }
}

describe('archived panel', () => {
  it('draws one row per archived conversation, newest first', () => {
    const { view } = bench({
      archived: ['old', 'new'],
      sessions: [
        summary('old', { title: 'Old work', updatedAt: 100 }),
        summary('new', { title: 'New work', updatedAt: 900 }),
        summary('live', { title: 'Live', updatedAt: 800 }),
      ],
    })
    const rows = view.container.querySelectorAll('[data-archived-row]')
    expect([...rows].map(row => row.getAttribute('data-archived-row'))).toEqual(['new', 'old'])
    // The non-archived conversation is not the panel's business.
    expect(view.queryByText('Live')).toBeNull()
  })

  it('explains how to archive when nothing is archived yet', () => {
    const { view } = bench({ archived: [], sessions: [summary('a')] })
    const empty = view.container.querySelector('[data-archived-empty]')
    expect(empty?.textContent).toContain(zh['empty.none'])
    expect(empty?.textContent).toContain(zh['empty.noneHint'])
  })

  it('filters by folder and reports a query with no match', () => {
    const { view } = bench({
      archived: ['a', 'b'],
      sessions: [
        summary('a', { title: 'Parser fix', cwd: '/work/parser', updatedAt: 200 }),
        summary('b', { title: 'Docs pass', cwd: '/work/site', updatedAt: 100 }),
      ],
    })
    const search = view.container.querySelector('[data-archived-search]') as HTMLInputElement
    act(() => { fireEvent.change(search, { target: { value: 'site' } }) })
    expect([...view.container.querySelectorAll('[data-archived-row]')]
      .map(row => row.getAttribute('data-archived-row'))).toEqual(['b'])

    act(() => { fireEvent.change(search, { target: { value: 'nothing' } }) })
    expect(view.container.querySelector('[data-archived-empty]')?.textContent)
      .toContain(zh['empty.query'].replace('{query}', 'nothing'))
  })

  it('restores through the row context menu and drops the row once the set agrees', async () => {
    const { view, restore } = bench({
      archived: ['a'],
      sessions: [summary('a', { title: 'Parser fix', updatedAt: 200 })],
    })
    act(() => {
      fireEvent.contextMenu(view.container.querySelector('[data-archived-row="a"]')!)
    })
    const restoreItem = await view.findByText(zh['menu.restore'])
    await act(async () => { fireEvent.click(restoreItem) })
    expect(restore).toHaveBeenCalledWith('a')
    expect(view.container.querySelector('[data-archived-row="a"]')).toBeNull()
    expect(view.container.querySelector('[data-archived-empty]')).not.toBeNull()
  })

  it('opens a conversation on click without restoring it', () => {
    const { view, open, restore } = bench({
      archived: ['a'],
      sessions: [summary('a', { title: 'Parser fix', updatedAt: 200 })],
    })
    act(() => { fireEvent.click(view.container.querySelector('[data-archived-row="a"]')!) })
    expect(open).toHaveBeenCalledWith('a')
    expect(restore).not.toHaveBeenCalled()
  })

  it('keeps the row and reports the reason when the Host rejects the restore', async () => {
    const { view } = bench({
      archived: ['a'],
      sessions: [summary('a', { title: 'Parser fix', updatedAt: 200 })],
      restore: async () => { throw new Error('registry unavailable') },
    })
    act(() => {
      fireEvent.contextMenu(view.container.querySelector('[data-archived-row="a"]')!)
    })
    const restoreItem = await view.findByText(zh['menu.restore'])
    await act(async () => { fireEvent.click(restoreItem) })
    const alert = await view.findByRole('alert')
    expect(alert.textContent).toContain('registry unavailable')
    // Nothing changed on the Host, so nothing may vanish from the list.
    expect(view.container.querySelector('[data-archived-row="a"]')).not.toBeNull()
  })

  it('counts the archive set, not the filtered rows', () => {
    const { view } = bench({
      archived: ['a', 'b'],
      sessions: [
        summary('a', { title: 'Parser fix', cwd: '/work/parser', updatedAt: 200 }),
        summary('b', { title: 'Docs pass', cwd: '/work/site', updatedAt: 100 }),
      ],
    })
    const header = view.container.querySelector('[data-archived-panel]')!.firstElementChild!
    expect(within(header as HTMLElement).getByText(zh['count'].replace('{count}', '2'))).toBeTruthy()
  })
})

/**
 * The wiring the panel cannot test about itself: which client service `apply`
 * hands the restore to.
 *
 * A panel can render and menu correctly while pointing its restore at the wrong
 * object. `ctx.workspaces` is the pure Workspace projection — rows and the
 * archive set, no commands — so reaching it for a verb fails only at click time,
 * on a surface no component test touches. This case pins the service instead.
 */
describe('plugin wiring', () => {
  /** Capture every component apply registers, plus the services it was handed. */
  function wiring() {
    const unarchiveSession = vi.fn(async () => {})
    const set = source<readonly SessionId[]>(['a' as SessionId])
    // The projection: a Workspace list snapshot carrying the archive set, and
    // deliberately no commands.
    const workspaces = {
      list: {
        getSnapshot: () => ({ items: [], archivedSessionIds: set.getSnapshot() }),
        subscribe: set.subscribe,
      },
    }
    const registered: Array<ComponentType<never>> = []
    const ctx = {
      locale: { register: () => () => {}, bind: () => (key: string) => key },
      workspaces,
      uiWorkspace: { unarchiveSession },
      sessions: { open: () => {} },
      effect: (run: () => unknown) => { void run(); return () => {} },
      slots: {
        register: (_options: unknown, component: ComponentType<never>) => {
          registered.push(component)
          return () => {}
        },
        inject: (_name: string, run: () => unknown) => { void run() },
      },
    }
    apply(ctx as never)
    return { registered, unarchiveSession, workspaces }
  }

  it('restores through uiWorkspace, not the command-free projection', async () => {
    const { registered, unarchiveSession, workspaces } = wiring()
    // The projection carries no verb: routing a restore here fails only at
    // click time, which is exactly the defect this case pins.
    expect(Object.hasOwn(workspaces, 'unarchiveSession')).toBe(false)

    // Render what apply registered and drive the panel's own restore path.
    const Panel = registered.at(-1)!
    const sessions = source(listingOf(summary('a', { title: 'Parser fix', updatedAt: 200 })))
    const props = {
      useSessions: (select: (state: SessionListState) => unknown) => select(sessions.getSnapshot()),
      t: makeTranslate(zh),
    }
    render(createElement(Panel, props as never))
    act(() => {
      fireEvent.contextMenu(document.querySelector('[data-archived-row="a"]')!)
    })
    await act(async () => { fireEvent.click(await screen.findByText(zh['menu.restore'])) })
    expect(unarchiveSession).toHaveBeenCalledWith('a')
  })
})
