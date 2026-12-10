/**
 * Changes plugin, browser half: register `changes` as a right-Sidebar tab type,
 * put its entry button in the conversation header, and publish nothing else.
 *
 * The type reaches the Sidebar through its public path only: the definition into
 * `ctx.sidebarRightTabs`, the body into the keyed `sidebar.right.pane.tab` seat,
 * and the chip title into `sidebar.right.pane.tab.title`, both under the
 * definition's `id`. Nothing here reaches into the Sidebar's store, its panes, or
 * its sequence.
 *
 * Where the list comes from is the one decision worth restating: the file
 * vocabulary is not re-derived here. `ui-deliverables` already folds every
 * successful first-party mutation call into Turn data, so this window is a fold
 * over those values — the same fact the "Files changed" row under a reply reads.
 * Composing that plugin out therefore empties this window rather than making it
 * disagree with the transcript.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { ChangesBody } from './ChangesBody.tsx'
import { ChangesEntry, type ChangesEntryInjected } from './ChangesEntry.tsx'
import { ChangesTitle } from './ChangesTitle.tsx'
import { CHANGES_ID, CHANGES_KIND, changesDefinition } from './definition.tsx'
import { DesktopAvailability, changesFace } from './face.ts'
import { createChangesStore } from './store.ts'
import { en, zh, type SidebarChangesKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Changes window copy: entry, header, rows, preview, and failure lines. */
    sidebarChanges: SidebarChangesKey
  }
}

export { ChangesBody, type ChangesBodyProps } from './ChangesBody.tsx'
export { ChangesEntry, type ChangesEntryProps } from './ChangesEntry.tsx'
export { absolutePathOf, changedFilesOf, fileAddressFor, type ChangedFile } from './collection.ts'
export type { ChangesInjected, ChangesRemote, TextRead } from './face.ts'
export { DesktopAvailability, MAX_PREVIEW_LINES, decodePreview } from './face.ts'
export { NATIVE_OPEN_EXTENSIONS, opensNatively } from './native-open.ts'
export type { ChangesState, ChangesTabState, PreviewState } from './store.ts'
export { CHANGES_ID, CHANGES_KIND } from './definition.tsx'

/** This package's copy namespace. */
const NS = 'sidebarChanges'

/** Required browser services: the tab registry, the slot registry, copy, and the Remote carrier. */
export const inject = ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'remote', 'remote.workspaceFiles', 'remote.session']

/**
 * Client plugin body: register the type, its dictionaries, its body, its chip
 * title, and the header entry.
 * @param ctx - client root context carrying the registry, the slots, copy, and the Remote face.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.sidebarRightTabs.register(changesDefinition(t)), 'ui-sidebar-changes: changes type')
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-sidebar-changes: dictionaries')

  // The desktop question is asked once per page, before any row can act on it.
  const desktop = new DesktopAvailability(ctx.remote)
  void desktop.load()
  const store = createChangesStore()
  const face = changesFace(ctx.remote, desktop)
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: CHANGES_ID, locale: NS, store, inject: face },
    ChangesBody,
  )), 'ui-sidebar-changes: changes tab body')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab.title', key: CHANGES_ID },
    ChangesTitle,
  )), 'ui-sidebar-changes: changes tab title')

  // The header's utilities list is the one header seat that admits several
  // entries; the corner beside it belongs to the right Sidebar's own control.
  // Opening a page type expands the column in the same step, so the entry is a
  // single command. Without a changed file the button renders nothing, so the
  // seat costs a quiet header nothing.
  ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'changes',
    // Before the open-in-app button, which reserves the far end of the row.
    order: 20,
    locale: NS,
    inject: (): ChangesEntryInjected => ({ open: () => { ctx.sidebarRight.openTab(CHANGES_KIND) } }),
  }, ChangesEntry)), 'ui-sidebar-changes: header entry')
}
