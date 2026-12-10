/**
 * The rows themselves: what a session list looks like once the archive set has
 * been applied and a query has been typed.
 *
 * Everything here is a pure function of its arguments, so the panel's ordering
 * and filtering are testable without a DOM.
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'

/** One archived conversation, as the panel draws it. */
export interface ArchivedRow {
  /** Session identity; the restore command takes exactly this. */
  readonly id: SessionId
  /** Human-facing label: durable title, then projected display title. */
  readonly title: string
  /** Working directory the conversation owned, when it recorded one. */
  readonly cwd?: string
  /** Durable message time, used for ordering and the row's relative stamp. */
  readonly updatedAt: number
  /** Whether the session is still running — an archived session can be resumed mid-turn. */
  readonly running: boolean
}

/**
 * Fold the archive set over the session list.
 *
 * A row exists only when the archive set names it AND the list still carries a
 * summary: the archive set is a display filter layered over accounting, so an id
 * whose log has disappeared leaves the archive but has nothing to draw. Ordering
 * is most-recently-touched first, matching how the workspace browser orders live
 * sessions.
 * @param list - the session list projection.
 * @param archivedSessionIds - the registry-global archive set, in archive order.
 * @returns the archived conversations, newest first.
 */
export function archivedRowsOf(
  list: SessionListState,
  archivedSessionIds: readonly SessionId[],
): readonly ArchivedRow[] {
  const rows: ArchivedRow[] = []
  for (const id of archivedSessionIds) {
    const summary = list.byId[id]
    if (summary === undefined) continue
    rows.push({
      id,
      title: summary.title !== undefined && summary.title !== '' ? summary.title : summary.displayTitle,
      ...(summary.cwd === undefined ? {} : { cwd: summary.cwd }),
      updatedAt: summary.updatedAt,
      running: summary.running,
    })
  }
  rows.sort((left, right) => right.updatedAt - left.updatedAt)
  return rows
}

/**
 * Keep the rows a query matches.
 *
 * The query is matched case-insensitively against the title and the working
 * directory, because a reader looking for an old conversation usually remembers
 * the project it touched rather than its exact title. A blank query keeps
 * everything.
 * @param rows - archived rows in display order.
 * @param query - literal text typed into the panel's search field.
 * @returns the matching rows, in their original order.
 */
export function filterRows(rows: readonly ArchivedRow[], query: string): readonly ArchivedRow[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return rows
  return rows.filter(row => (
    row.title.toLowerCase().includes(needle)
    || (row.cwd !== undefined && row.cwd.toLowerCase().includes(needle))
  ))
}

/** The folder a working directory ends with, for the row's muted second line. */
export function folderOf(cwd: string): string {
  const trimmed = cwd.replace(/[\\/]+$/, '')
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return cut === -1 ? trimmed : trimmed.slice(cut + 1)
}
