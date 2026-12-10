/**
 * The changes window's view state: which row is selected and what its preview
 * holds.
 *
 * The file list itself is not state — it is folded from the Conversation on every
 * render (see `collection.ts`), so it can never go stale against the transcript.
 * What IS state is the reader's own progress: a selected path, and one preview
 * load per path that survived a tab switch or a re-selection. It lives in a
 * Slot-standard exclusive store (one instance per session) bucketed by tab id,
 * because two windows of this kind in one session are read independently.
 */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import type { RemoteFailure } from '@deepseek-ai/dsh-api-remotes/client'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'

/**
 * One file's preview, as the reader waits for it or reads it.
 *
 * `binary` and `tooLarge` are outcomes, not failures: the file exists and the
 * reader is told why this pane will not show it, which is a different experience
 * from a read that broke.
 */
export type PreviewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly text: string; readonly truncated: boolean }
  | { readonly kind: 'binary' }
  | { readonly kind: 'tooLarge' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'directory' }
  | { readonly kind: 'failed'; readonly failure: RemoteFailure }

/** One tab's window: what it has selected and what it has loaded. */
export interface ChangesTabState {
  /** The selected row's absolute path; undefined selects nothing. */
  selected?: string
  /** Preview state by absolute path; an absent path was never asked for. */
  previews: Record<string, PreviewState>
}

/** Every tab's window, keyed by tab id. */
export interface ChangesState {
  byTab: Record<TabId, ChangesTabState>
}

/**
 * One tab's bucket, which every writer after `start` relies on: the panel only
 * writes while the record's signal is live, and `forget` runs on its abort.
 * @param state - the draft.
 * @param tabId - the tab being written.
 * @returns the tab's window.
 */
function bucket(state: ChangesState, tabId: TabId): ChangesTabState {
  const window = state.byTab[tabId]
  if (window === undefined) throw new Error(`ui-sidebar-changes: no window for tab "${tabId}"`)
  return window
}

/** The store's write set; every action names the tab it writes. */
type ChangesActions = {
  start: (draft: ChangesState, tabId: TabId) => void
  selected: (draft: ChangesState, tabId: TabId, path: string) => void
  loading: (draft: ChangesState, tabId: TabId, path: string) => void
  loaded: (draft: ChangesState, tabId: TabId, path: string, preview: PreviewState) => void
  forget: (draft: ChangesState, tabId: TabId) => void
}

/**
 * Declare the changes window's store.
 *
 * A factory rather than a shared handle: the registration declares it as an
 * exclusive store, so the framework mints one instance per session.
 * @returns the store handle to declare on the registration.
 */
export function createChangesStore(): EngineStoreHandle<ChangesState, ChangesActions> {
  return defineStore({
    init: (): ChangesState => ({ byTab: {} }),
    actions: {
      /**
       * Seed one tab's window, empty and selecting nothing.
       * @param d - draft state.
       * @param tabId - the tab being drawn.
       */
      start: (d, tabId: TabId) => {
        d.byTab[tabId] = { previews: {} }
      },
      /**
       * Select one row.
       * @param d - draft state.
       * @param tabId - the tab being drawn.
       * @param path - the row's absolute path.
       */
      selected: (d, tabId: TabId, path: string) => {
        bucket(d, tabId).selected = path
      },
      /**
       * Mark one file as being read.
       * @param d - draft state.
       * @param tabId - the tab being drawn.
       * @param path - the file's absolute path.
       */
      loading: (d, tabId: TabId, path: string) => {
        bucket(d, tabId).previews[path] = { kind: 'loading' }
      },
      /**
       * Record one file's preview outcome.
       * @param d - draft state.
       * @param tabId - the tab being drawn.
       * @param path - the file's absolute path.
       * @param preview - what the reader should now draw.
       */
      loaded: (d, tabId: TabId, path: string, preview: PreviewState) => {
        bucket(d, tabId).previews[path] = preview
      },
      /**
       * Forget one tab's window, for a tab record that is gone.
       * @param d - draft state.
       * @param tabId - the tab that went away.
       */
      forget: (d, tabId: TabId) => {
        d.byTab = Object.fromEntries(Object.entries(d.byTab).filter(([id]) => id !== tabId))
      },
    },
  })
}
