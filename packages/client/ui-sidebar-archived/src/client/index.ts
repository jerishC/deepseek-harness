/**
 * Browser half of the archived-conversations panel.
 *
 * The panel needs three facts from outside itself: the archive set, the session
 * list, and the restore command. The first two arrive as hooks over the standard
 * session and Workspace projections; the third goes through `ctx.uiWorkspace`,
 * the client service that owns the archive verbs, so this package never speaks
 * the Remote wire directly.
 *
 * The two are different objects and both are needed: `ctx.workspaces` is the
 * pure Workspace projection (rows and the archive set), while `ctx.uiWorkspace`
 * is the UI service carrying the commands.
 *
 * The panel is registered twice over, the way the sidebar's panel list works: a
 * `sidebar.panellist` icon selects the panel, and a `main` keyed entry under the
 * same id is the body the layout shows once it is selected.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ArchivedIcon } from './ArchivedIcon.tsx'
import { createArchivedPanel } from './ArchivedPanel.tsx'
import { en, NS, zh } from './locales.ts'

export { createArchivedPanel } from './ArchivedPanel.tsx'
export type { ArchivedPanelHost, ArchivedPanelProps } from './ArchivedPanel.tsx'
export type { ArchivedRow } from './rows.ts'
export { archivedRowsOf, filterRows, folderOf } from './rows.ts'

/** Slots this package renders into. */
export const inject = [
  'slots',
  'locale',
  'layout',
  'workspaces',
  'sessions',
  'uiWorkspace',
]

/** Main-panel id: also the `sidebar.panellist` list id that selects it. */
export const ARCHIVED_PANEL_ID = 'archived'

/**
 * Client plugin body: register the dictionaries, the rail icon that selects the
 * panel, and the panel body itself.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-sidebar-archived: dictionaries')

  // The icon only selects; the layout keys the body off the same id. The rail
  // label is resolved from this namespace by the sidebar shell.
  ctx.effect(() => ctx.slots.register({
    name: 'sidebar.panellist',
    id: ARCHIVED_PANEL_ID,
    // After the workspace browser's own panel; further down the rail is fine.
    order: 30,
    // The list resolves labels through this callback, so the rail text follows
    // the active language without a re-registration.
    label: () => ctx.locale.bind(NS)('panel.label'),
  }, ArchivedIcon), 'ui-sidebar-archived: rail icon')

  // `main` declares no inject face, so the panel is built over the controllers
  // this plugin already holds and registered as one ready-made component.
  const ArchivedPanel = createArchivedPanel({
    useArchived: select => selectArchiveSet(ctx, select),
    restore: async (sessionId) => { await ctx.uiWorkspace.unarchiveSession(sessionId) },
    open: (sessionId) => { ctx.sessions.open(sessionId) },
  })
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: ARCHIVED_PANEL_ID,
    locale: NS,
  }, ArchivedPanel))
}

/**
 * One selector hook over the registry-global archive set.
 * @param ctx - client root context holding the Workspace controller.
 * @param select - projection applied to the archive set.
 * @returns the selected value, re-read when the set changes.
 */
function selectArchiveSet<T>(
  ctx: ClientContext,
  select: (ids: readonly SessionId[]) => T,
): T {
  return select(useWorkspaceArchive(ctx))
}

/** Subscribe the calling component to the archive set. */
function useWorkspaceArchive(ctx: ClientContext): readonly SessionId[] {
  return useSyncExternalStore(
    listener => ctx.workspaces.list.subscribe(listener),
    () => ctx.workspaces.list.getSnapshot().archivedSessionIds,
  )
}
