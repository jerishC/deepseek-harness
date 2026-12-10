/**
 * The conversation's changed-file vocabulary: one fold over the Turn data the
 * deliverables plugin already publishes.
 *
 * `ui-deliverables` folds every successful first-party mutation call into
 * `DeliverablesTurnData` on the Turn it happened in, so the whole conversation's
 * changed files are the concatenation of those values across the timeline — no
 * Host half, no workspace scan, and no second reading of the Session log. This
 * module only folds and de-duplicates; the UI never re-derives what a mutation
 * is, so the "Files changed" row under a reply and this window can never
 * disagree about which files a Turn produced.
 */
import type { ConversationSnapshot } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { DeliverablesTurnData, PresentedPath } from '@deepseek-ai/dsh-client-ui-deliverables/client'

/** One file the conversation created or modified, with where it happened. */
export interface ChangedFile {
  /** The tool-supplied path, exactly as the mutation call spelled it. */
  readonly path: string
  /** The Turn that first produced this file. */
  readonly firstTurn: number
  /** The Turn that most recently produced this path. */
  readonly lastTurn: number
  /** The latest `present` delivery of this path, with its durable open coordinates. */
  readonly presented?: PresentedPath
}

/**
 * Fold one Turn's deliverables into the running list.
 *
 * Paths keep first-seen order and appear once, so a file written in one Turn and
 * edited in three later ones is one row; `lastTurn` follows the latest mutation
 * and `presented` the latest declaration, both of which the row shows. A Turn
 * whose Definition published no value contributes nothing.
 * @param byPath - the accumulation so far, mutated in place for one pass.
 * @param turn - the Turn whose deliverables are being folded.
 * @returns the same accumulation, for chaining.
 */
function foldTurn(byPath: Map<string, ChangedFile>, turn: number, data: Readonly<DeliverablesTurnData>): void {
  for (const produced of data.produced) {
    const existing = byPath.get(produced.path)
    byPath.set(produced.path, {
      path: produced.path,
      firstTurn: existing?.firstTurn ?? turn,
      lastTurn: turn,
      ...existing?.presented === undefined ? {} : { presented: existing.presented },
    })
  }
  for (const delivered of data.presented ?? []) {
    const existing = byPath.get(delivered.path)
    byPath.set(delivered.path, {
      path: delivered.path,
      firstTurn: existing?.firstTurn ?? turn,
      lastTurn: existing?.lastTurn ?? turn,
      presented: delivered,
    })
  }
}

/**
 * Every file the conversation created or modified, in first-seen order.
 *
 * The timeline's Turn order is the read order, so the window lists files the way
 * the conversation made them rather than the way the transcript happens to be
 * paged in. Turns whose definitions published no deliverables are skipped
 * without a lookup per key.
 * @param conversation - the current Conversation's assembled target snapshots.
 * @returns the folded rows; empty when this conversation changed nothing.
 */
export function changedFilesOf(conversation: ConversationSnapshot | undefined): readonly ChangedFile[] {
  const timeline = conversation?.views.get('chat')?.timeline
  if (timeline === undefined) return []
  const byPath = new Map<string, ChangedFile>()
  for (const turn of timeline.turnOrder) {
    const location = timeline.turns.get(turn)
    const data = location?.data.get('deliverables')
    if (data === undefined) continue
    foldTurn(byPath, turn, data)
  }
  return [...byPath.values()]
}

/**
 * The child path of one changed-file row under the session's workspace root.
 *
 * A mutation may be spelled relative (the model usually writes
 * `packages/x/src/y.ts`), so a row is absolute only when it already is; every
 * other row is joined onto the root the way the file tree joins a listing entry.
 * The separator test covers both platforms because the Host resolves either.
 * @param root - the session's working directory.
 * @param path - the path a mutation call carried.
 * @returns an absolute path usable for `workspaceFiles` and the file tree's openers.
 */
export function absolutePathOf(root: string, path: string): string {
  if (path.startsWith('/') || /^[A-Za-z]:[\\/]/u.test(path) || path.startsWith('\\\\')) return path
  return `${root.replace(/[/\\]+$/u, '')}/${path.replace(/^\.\//u, '')}`
}

/**
 * The row's address as the right Sidebar's file viewers claim it.
 *
 * Re-exported through the panel so the caller needs no second path utility
 * import; the composition itself lives in `@deepseek-ai/dsh-util-workspace-path`.
 */
export { fileAddressFor } from '@deepseek-ai/dsh-util-workspace-path'
