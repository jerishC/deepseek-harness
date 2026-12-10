// @vitest-environment jsdom
/**
 * The window's body and its header entry, mounted over a real store instance and
 * a scripted conversation.
 *
 * What is asserted is the reader's contract: the list is the conversation's
 * changed files in the order they were made, a row shows the basename in full ink
 * with its directories muted, clicking a row selects it and reads exactly that
 * absolute path, the preview draws the text with line numbers or the line that
 * stands in for it, a name the pane cannot render goes to the desktop instead,
 * and the header entry counts the same evidence and disappears when there is none.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { makeTranslate, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteFailure } from '@deepseek-ai/dsh-api-remotes/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationSnapshot, ConversationTimelineSnapshot, TurnLocation } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { DeliverablesTurnData } from '@deepseek-ai/dsh-client-ui-deliverables/client'
import type { SidebarRightTabActions } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'
import { ChangesBody, failureLine } from '../src/client/ChangesBody.tsx'
import type { ChangesBodyProps } from '../src/client/ChangesBody.tsx'
import { ChangesEntry } from '../src/client/ChangesEntry.tsx'
import type { ChangesEntryProps } from '../src/client/ChangesEntry.tsx'
import { zh } from '../src/client/locales.ts'
import { createChangesStore } from '../src/client/store.ts'

const SESSION = 's-test' as SessionId
const ROOT = '/work/app'
const TAB = 'tab-1' as TabId

/** Test-local selector hook over a framework-neutral store instance. */
function hookOf<T>(inst: { subscribe: (fn: () => void) => () => void; getSnapshot: () => T }) {
  return function useSelector<S>(sel: (s: T) => S): S {
    return sel(useSyncExternalStore(inst.subscribe, inst.getSnapshot))
  }
}

/** A Turn whose only business value is the deliverables data given here. */
function turn(number: number, data: DeliverablesTurnData): TurnLocation {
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

/** A Conversation snapshot over the given Turns. */
function conversationOver(turns: readonly TurnLocation[]): ConversationSnapshot {
  const timeline: ConversationTimelineSnapshot = {
    turnOrder: turns.map(item => item.turn),
    turns: new Map(turns.map(item => [item.turn, item])),
  }
  const chat = { timeline }
  return { views: { get: () => chat as never }, activeTargets: new Set() }
}

const TWO_TURNS = conversationOver([
  turn(1, {
    produced: [{ seq: 3, path: 'src/a.ts' }, { seq: 5, path: 'docs/guide.md' }],
    presented: [{ seq: 6, index: 0, path: 'docs/guide.md' }],
  }),
  turn(2, { produced: [{ seq: 9, path: 'src/a.ts' }, { seq: 10, path: 'out/report.docx' }] }),
])

afterEach(() => { cleanup() })

/** What a spec holds after mounting: the view and every hand on the window. */
interface Mounted {
  readonly view: ReturnType<typeof render>
  readonly select: ReturnType<typeof vi.fn>
  readonly openNative: ReturnType<typeof vi.fn>
  readonly revealNative: ReturnType<typeof vi.fn>
  readonly setDesktop: (value: boolean | null) => void
  readonly signal: AbortSignal
  /** The store's actions, so a spec can land a preview the way the face does. */
  readonly storeActions: ReturnType<ReturnType<typeof createChangesStore>['create']>['actions']
  /** The tab the body was mounted for. */
  readonly tabId: TabId
}

/**
 * Mount the body.
 * @param options - the session's working directory, the conversation to fold, and the desktop answer.
 */
function mountBody(options: {
  cwd?: string | null
  conversation?: ConversationSnapshot
  desktop?: boolean
} = {}): Mounted {
  const { cwd = ROOT, conversation = TWO_TURNS, desktop = true } = options
  const instance = createChangesStore().create()
  const select = vi.fn()
  const openNative = vi.fn()
  const revealNative = vi.fn()
  let desktopSnapshot: boolean | null = desktop
  const desktopListeners = new Set<() => void>()
  const controller = new AbortController()
  const tabActions: Pick<SidebarRightTabActions, 'openResource'> = { openResource: vi.fn() }
  const sessions = { byId: cwd === null ? {} : { [SESSION]: { cwd } } } as unknown as SessionListState
  const props = {
    useTabInfo: () => ({
      sidebar: { expanded: true, fullscreen: false },
      panel: { id: 'pane-1' },
      tab: {
        id: TAB, kind: 'changes', contentId: 'changes', title: zh['type.label'], visible: true,
        navigation: { address: 'changes', params: undefined, revision: 1 },
        signal: controller.signal,
        actions: tabActions,
      },
    }),
    sessionId: SESSION,
    useSessions: <S,>(sel: (s: SessionListState) => S) => sel(sessions),
    useConversation: <S,>(sel: (s: ConversationSnapshot) => S) => sel(conversation),
    useStore: hookOf(instance),
    actions: instance.actions,
    select,
    openNative,
    revealNative,
    useDesktop: hookOf({
      getSnapshot: () => desktopSnapshot,
      subscribe: (listener: () => void) => {
        desktopListeners.add(listener)
        return () => { desktopListeners.delete(listener) }
      },
    }),
    t: makeTranslate(zh),
  }
  const view = render(<ChangesBody {...props as unknown as ChangesBodyProps} />)
  return {
    view,
    select,
    openNative,
    revealNative,
    setDesktop: (value) => {
      desktopSnapshot = value
      for (const listener of desktopListeners) listener()
    },
    signal: controller.signal,
    storeActions: instance.actions,
    tabId: TAB,
  }
}

/** Mount the header entry over a conversation that produced `count` files. */
function mountEntry(count: number): { view: ReturnType<typeof render>; open: ReturnType<typeof vi.fn> } {
  const open = vi.fn()
  const turns = count === 0
    ? []
    : [turn(1, { produced: Array.from({ length: count }, (_, index) => ({ seq: index + 1, path: `f${index}.txt` })) })]
  const props = {
    useConversation: <S,>(sel: (s: ConversationSnapshot) => S) => sel(conversationOver(turns)),
    open,
    t: makeTranslate(zh),
  }
  return { view: render(<ChangesEntry {...props as unknown as ChangesEntryProps} />), open }
}

/** Row paths in document order. */
function rowPaths(root: HTMLElement): string[] {
  return [...root.querySelectorAll('[data-changes-path]')].map(item => item.getAttribute('data-changes-path')!)
}

describe('ChangesBody', () => {
  it('lists the conversation\'s changed files in the order they were made, one row each', () => {
    const { view } = mountBody()
    expect(view.container.querySelector('[data-changes-state="list"]')).not.toBeNull()
    expect(rowPaths(view.container)).toEqual([
      `${ROOT}/src/a.ts`,
      `${ROOT}/docs/guide.md`,
      `${ROOT}/out/report.docx`,
    ])
    expect(view.container.textContent).toContain('3 个文件')
    // The row's name is the basename; its directories stay in the same line, muted.
    const row = view.container.querySelector(`[data-changes-path="${ROOT}/docs/guide.md"]`)
    expect(row?.textContent).toContain('guide.md')
    expect(row?.textContent).toContain('docs/')
    expect(row?.getAttribute('title')).toBe('docs/guide.md')
  })

  it('marks a declared delivery on its row', () => {
    const { view } = mountBody()
    expect(view.container.querySelector(`[data-changes-path="${ROOT}/docs/guide.md"] [data-changes-delivered]`)).not.toBeNull()
    expect(view.container.querySelector(`[data-changes-path="${ROOT}/src/a.ts"] [data-changes-delivered]`)).toBeNull()
  })

  it('selects a row and reads exactly that absolute path', () => {
    const { view, select, signal } = mountBody()
    fireEvent.click(view.container.querySelector(`[data-changes-path="${ROOT}/src/a.ts"]`)!)
    expect(select).toHaveBeenCalledWith(TAB, `${ROOT}/src/a.ts`, signal)
    expect(view.container.querySelector(`[data-changes-path="${ROOT}/src/a.ts"]`)?.getAttribute('data-changes-selected')).not.toBeNull()
    expect(view.container.querySelector('[data-changes-preview]')?.getAttribute('data-changes-preview')).toBe('loading')
  })

  it('draws a loaded preview with line numbers', () => {
    const mounted = mountBody()
    fireEvent.click(mounted.view.container.querySelector(`[data-changes-path="${ROOT}/src/a.ts"]`)!)
    act(() => {
      mounted.storeActions.loaded(mounted.tabId, `${ROOT}/src/a.ts`, {
        kind: 'ready', text: 'const a = 1\nconst b = 2', truncated: false,
      })
    })
    const preview = mounted.view.container.querySelector('[data-changes-preview="ready"]')
    expect(preview).not.toBeNull()
    const lines = [...preview!.querySelectorAll('[data-changes-line]')]
    expect(lines).toHaveLength(2)
    expect(lines[0]?.textContent).toBe('1const a = 1')
    expect(lines[1]?.textContent).toBe('2const b = 2')
  })

  it('says a long preview was cut', () => {
    const mounted = mountBody()
    act(() => {
      mounted.storeActions.loaded(mounted.tabId, `${ROOT}/src/a.ts`, { kind: 'ready', text: 'a\nb', truncated: true })
      mounted.storeActions.selected(mounted.tabId, `${ROOT}/src/a.ts`)
    })
    expect(mounted.view.container.textContent).toContain('文件较大，只显示前 2 行。')
  })

  it('stands in for a binary file, an empty one, and a file that is gone', () => {
    const binary = mountBody()
    act(() => {
      binary.storeActions.loaded(binary.tabId, `${ROOT}/src/a.ts`, { kind: 'binary' })
      binary.storeActions.selected(binary.tabId, `${ROOT}/src/a.ts`)
    })
    expect(binary.view.container.querySelector('[data-changes-preview="binary"]')?.textContent).toBe(zh['preview.binary'])

    const empty = mountBody()
    act(() => {
      empty.storeActions.loaded(empty.tabId, `${ROOT}/src/a.ts`, { kind: 'ready', text: '', truncated: false })
      empty.storeActions.selected(empty.tabId, `${ROOT}/src/a.ts`)
    })
    expect(empty.view.container.querySelector('[data-changes-preview="empty"]')?.textContent).toBe(zh['preview.empty'])

    const missing = mountBody()
    act(() => {
      missing.storeActions.loaded(missing.tabId, `${ROOT}/src/a.ts`, {
        kind: 'failed',
        failure: new RemoteError('workspace-file/not-found', 'gone', { path: 'p' }),
      })
      missing.storeActions.selected(missing.tabId, `${ROOT}/src/a.ts`)
    })
    expect(missing.view.container.querySelector('[data-changes-preview="failed"]')?.textContent).toBe(zh['error.notFound'])
  })

  it('offers the desktop gestures only when the Host has a desktop', () => {
    const mounted = mountBody()
    act(() => {
      mounted.storeActions.selected(mounted.tabId, `${ROOT}/src/a.ts`)
    })
    expect(mounted.view.container.querySelector('[data-changes-native-open]')).not.toBeNull()
    act(() => { mounted.setDesktop(false) })
    expect(mounted.view.container.querySelector('[data-changes-native-open]')).toBeNull()
    act(() => { mounted.setDesktop(true) })
    fireEvent.click(mounted.view.container.querySelector('[data-changes-native-open]')!)
    expect(mounted.openNative).toHaveBeenCalledWith(`${ROOT}/src/a.ts`, expect.any(AbortSignal))
    fireEvent.click(mounted.view.container.querySelector('[data-changes-native-reveal]')!)
    expect(mounted.revealNative).toHaveBeenCalledWith(`${ROOT}/src/a.ts`, expect.any(AbortSignal))
  })

  it('says the conversation changed nothing yet', () => {
    const { view } = mountBody({ conversation: conversationOver([]) })
    expect(view.container.querySelector('[data-changes-state="empty"]')?.textContent).toBe(zh['empty.conversation'])
  })

  it('says the session has no workspace, and offers no rows', () => {
    const { view } = mountBody({ cwd: null })
    expect(view.container.querySelector('[data-changes-state="no-workspace"]')?.textContent).toBe(zh.noWorkspace)
  })

  it('hands a name the pane cannot render to the desktop instead of reading it', () => {
    const { view, select, openNative } = mountBody()
    fireEvent.click(view.container.querySelector(`[data-changes-path="${ROOT}/out/report.docx"]`)!)
    expect(openNative).toHaveBeenCalledWith(`${ROOT}/out/report.docx`, expect.any(AbortSignal))
    expect(select).not.toHaveBeenCalled()
  })
})

describe('ChangesEntry', () => {
  it('counts the conversation\'s changed files and opens the window', () => {
    const { view, open } = mountEntry(3)
    const button = view.container.querySelector('[data-changes-entry]')
    expect(button?.textContent).toContain('3')
    expect(button?.getAttribute('aria-label')).toBe('本次对话的变更，3 个文件')
    fireEvent.click(button!)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('renders nothing when the conversation changed no file', () => {
    const { view } = mountEntry(0)
    expect(view.container.querySelector('[data-changes-entry]')).toBeNull()
  })
})

describe('failureLine', () => {
  const t = makeTranslate(zh)

  it('names each actionable endpoint code in the reader\'s terms', () => {
    expect(failureLine(t, new RemoteError('workspace-file/not-found', 'x', { path: 'p' }))).toBe(zh['error.notFound'])
    expect(failureLine(t, new RemoteError('workspace-file/outside-workspace', 'x', { path: 'p' }))).toBe(zh['error.outsideWorkspace'])
    expect(failureLine(t, new RemoteError('workspace-file/not-regular-file', 'x', { path: 'p', kind: 'other' }))).toBe(zh['error.notFile'])
    expect(failureLine(t, new RemoteError('workspace-file/too-large', 'x', { path: 'p', limit: 1 }))).toBe(zh['error.tooLarge'])
  })

  it('repeats the Host\'s own words for anything else', () => {
    const failure = new RemoteError('gateway/internal', 'disk on fire', {}) as RemoteFailure
    expect(failureLine(t, failure)).toBe('读取失败：disk on fire')
  })
})
