/**
 * The changes window's asynchronous half: reading one file's text into the store,
 * and the two desktop gestures for a row.
 *
 * The panel awaits nothing. It calls `select` / `load`, and this face performs the
 * read through the Session's own workspace endpoints, writing the outcome with
 * the store's own actions — the Slot-standard `inject` shape, so the session id
 * is resolved by the framework and the write set stays the store's. This package
 * therefore implements no file access of its own: `workspaceFiles.readAll`
 * applies every gate the Sidebar's other panes apply (root containment, size cap,
 * regular files only), so a preview here cannot see a byte they would refuse.
 *
 * Cleanup rides the owner's `signal`: no read is made for a record that already
 * ended, one load per path is in flight, and when the record goes away the
 * bucket and the tab's read bookkeeping are forgotten, so a late settlement
 * writes into nothing.
 */
import type { ClientRemote, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceFileBytes } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { BoundActions } from '@deepseek-ai/dsh-client-store'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PreviewState, createChangesStore } from './store.ts'

/** Lines kept when a file is long enough that rendering all of it would stall the pane. */
export const MAX_PREVIEW_LINES = 4000

/** The slice of the Client Remote face this package calls, exactly as the Host declares it. */
export type ChangesRemote = {
  readonly workspaceFiles: Pick<ClientRemote['workspaceFiles'], 'readAll' | 'stat'>
  readonly session: Pick<ClientRemote['session'], 'canOpenWorkspacePath' | 'openWorkspacePath'>
}

/** The panel's injected business face, as the body receives it. */
export interface ChangesInjected {
  /**
   * Select one row and load its preview.
   * @param tabId - the tab being read.
   * @param absolutePath - the file's absolute path.
   * @param signal - the tab record's lifetime.
   */
  readonly select: (tabId: TabId, absolutePath: string, signal: AbortSignal) => void
  /**
   * Hand one row to the desktop's own application.
   * @param absolutePath - the file's absolute path.
   * @param signal - the tab record's lifetime.
   */
  readonly openNative: (absolutePath: string, signal: AbortSignal) => void
  /**
   * Show one row in the desktop's file manager.
   * @param absolutePath - the file's absolute path.
   * @param signal - the tab record's lifetime.
   */
  readonly revealNative: (absolutePath: string, signal: AbortSignal) => void
  /** Selector-hook sources: whether the Host can hand a path to a desktop. */
  readonly hooks: {
    readonly desktop: {
      readonly getSnapshot: () => boolean | null
      readonly subscribe: (listener: () => void) => () => void
    }
  }
}

/**
 * The once-per-page desktop question, shared by every window of this type.
 *
 * A refused or failed call reads as no desktop, which hides the row gestures
 * rather than offering ones that cannot work — the same reading the file tree
 * makes, because both end up in `session.openWorkspacePath`.
 */
export class DesktopAvailability {
  private value: boolean | null = null
  private asked: Promise<void> | undefined
  private readonly listeners = new Set<() => void>()

  /** @param remote - the Client Remote face carrying `session.canOpenWorkspacePath`. */
  constructor(private readonly remote: Pick<ChangesRemote, 'session'>) {}

  /**
   * Ask once per page whether a desktop opener exists; concurrent calls share it.
   * @returns after the answer is published.
   */
  load(): Promise<void> {
    this.asked ??= this.ask()
    return this.asked
  }

  /** @returns the current answer; null until the Host replied. */
  getSnapshot = (): boolean | null => this.value

  /** @param listener - callback for answer changes. @returns the unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private async ask(): Promise<void> {
    let answer = false
    try {
      const result = await this.remote.session.canOpenWorkspacePath()
      answer = result.ok && result.value
    } catch {
      answer = false
    }
    this.value = answer
    for (const listener of [...this.listeners]) listener()
  }
}

/** What one file's bytes decode to, or why this pane will not draw them. */
export type TextRead =
  | { readonly kind: 'text'; readonly text: string; readonly truncated: boolean }
  | { readonly kind: 'binary' }

/**
 * Decode one read result into what the pane can draw.
 *
 * UTF-8 is decoded strictly: a container format or a byte string that is not
 * UTF-8 is reported as binary rather than rendered as replacement characters,
 * and the row keeps its desktop gesture for it. The line cap keeps a
 * multi-megabyte log from stalling the panel; the reader is told the text was
 * cut rather than silently shown a prefix.
 * @param bytes - the endpoint's base64 payload.
 * @returns the decoded text, or `binary`.
 */
export function decodePreview(bytes: string): TextRead {
  const raw = Uint8Array.from(atob(bytes), char => char.charCodeAt(0))
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(raw)
  } catch {
    return { kind: 'binary' }
  }
  const lines = text.split('\n')
  if (lines.length <= MAX_PREVIEW_LINES) return { kind: 'text', text, truncated: false }
  return { kind: 'text', text: lines.slice(0, MAX_PREVIEW_LINES).join('\n'), truncated: true }
}

/**
 * Bind the panel's face to one Remote carrier.
 * @param remote - the Client Remote face carrying `workspaceFiles` and `session`.
 * @param desktop - the shared desktop answer.
 * @returns the Slot `inject` factory: session and bound actions in, face out.
 */
export function changesFace(
  remote: ChangesRemote,
  desktop: DesktopAvailability,
): (sessionId: SessionId, actions: BoundActions<ReturnType<typeof createChangesStore>>) => ChangesInjected {
  return (sessionId, actions): ChangesInjected => {
    /**
     * Per tab, per absolute path: the read generation a settlement must match, so
     * a row selected twice settles once and a stale read writes nothing.
     */
    const generations = new Map<TabId, Map<string, number>>()
    const nextGeneration = (tabId: TabId, path: string): number => {
      const byPath = generations.get(tabId) ?? new Map<string, number>()
      generations.set(tabId, byPath)
      const generation = (byPath.get(path) ?? 0) + 1
      byPath.set(path, generation)
      return generation
    }
    const load = (tabId: TabId, path: string, signal: AbortSignal): void => {
      if (signal.aborted) return
      const generation = nextGeneration(tabId, path)
      actions.loading(tabId, path)
      void remote.workspaceFiles.readAll(sessionId, path, signal).then((result) => {
        // A newer read of this row was asked for since, or the record is gone
        // and its bookkeeping with it: nothing left for this one to write.
        if (generations.get(tabId)?.get(path) !== generation) return
        actions.loaded(tabId, path, outcomeOf(result))
      })
    }
    const gesture = (action: 'open' | 'reveal', path: string, signal: AbortSignal): void => {
      if (signal.aborted) return
      void (async () => {
        // The opener receives a path and resolves nothing, so the Host's own
        // absolute path is read first, exactly as the file tree does.
        const stat = await remote.workspaceFiles.stat(sessionId, path, signal)
        if (!stat.ok) return
        const request = action === 'reveal'
          ? { path: stat.value.absolutePath, action: 'reveal' as const }
          : { path: stat.value.absolutePath }
        await remote.session.openWorkspacePath(request, signal)
      })().catch(() => {
        // Only cancellation rejects here, and a cancelled record has no row left to report to.
      })
    }
    return {
      select(tabId, path, signal) {
        if (signal.aborted) return
        actions.selected(tabId, path)
        load(tabId, path, signal)
      },
      openNative: (path, signal) => { gesture('open', path, signal) },
      revealNative: (path, signal) => { gesture('reveal', path, signal) },
      hooks: { desktop: { getSnapshot: desktop.getSnapshot, subscribe: desktop.subscribe } },
    }
  }
}

/**
 * Project one settled read onto the preview the store records.
 *
 * A path that is not a file and a file over the endpoint's cap are properties of
 * the row, not broken reads, so they become the pane's own two outcomes.
 * Everything else keeps its failure so the pane can repeat what the Host said.
 * @param result - the settled read the face performed.
 * @returns the preview state.
 */
function outcomeOf(result: RemoteResult<WorkspaceFileBytes>): PreviewState {
  if (result.ok) {
    const read = decodePreview(result.value.data)
    return read.kind === 'binary'
      ? { kind: 'binary' }
      : { kind: 'ready', text: read.text, truncated: read.truncated }
  }
  switch (result.error.code) {
    case 'workspace-file/too-large': return { kind: 'tooLarge' }
    case 'workspace-file/not-regular-file': return { kind: 'directory' }
    default: return { kind: 'failed', failure: result.error }
  }
}
