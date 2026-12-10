/**
 * Deliverables plugin, browser half: registers the produced-files row into
 * the chat view's turn-tail chain, and provides the `chatFileMentions`
 * service that links inline-code mentions of produced files in the closing
 * prose. All policy lives here — the supported mutation calls, mention
 * matching, chip cap, and copy — so
 * composing this plugin out of cordis.yml removes both surfaces entirely;
 * the owning view renders an empty chain and inert prose at zero cost.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-workspace-files/client'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import { dirname } from '../presented.ts'
import type { ChatFileMentions } from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { PresentedOpenController } from './present-open.ts'
import { PresentRow } from './PresentRow.tsx'
import { Deliverables, selectDeliverables, type DeliverablesInjected } from './Deliverables.tsx'
import { en, NS, zh, type DeliverablesKey } from './locales.ts'
import {
  deliverablesDefinition, presentedForClosing, producedFileMentions, selectProducedFiles,
} from './turn-deliverables.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Produced-files row copy. */
    'deliverables': DeliverablesKey
  }
}

export { ProducedFiles, type ProducedFilesProps } from './ProducedFiles.tsx'
export { producedForClosing } from './turn-deliverables.ts'
// The Turn data other surfaces fold over: a window listing the whole
// conversation's changes reads the same vocabulary this plugin publishes,
// instead of re-deriving which calls count as mutations.
export type { DeliverablesTurnData, PresentedPath } from './turn-deliverables.ts'

/** Required services for the tail-slot registration and its dictionaries. */
export const inject = [
  'slots',
  'locale',
  'uiConversation',
  'remote',
  'remote.session',
  // The mention reveal resolves a workspace-relative produced path to the
  // Host's absolute path before handing it to the opener.
  'remote.workspaceFiles',
]

/**
 * Client plugin body: register the dictionaries and the turn-tail entry.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  const opener = new PresentedOpenController()
  ctx.effect(() => () => opener.dispose())
  ctx.on('connection/reset', () => { opener.resetHost() })
  ctx.uiConversation.events.register(deliverablesDefinition)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-deliverables: dictionaries')
  ctx.slots.inject(
    'conversation.chat.turnTail',
    () => ctx.slots.register({
      name: 'conversation.chat.turnTail',
      select: selectDeliverables,
      locale: NS,
      inject: (sessionId: SessionId): DeliverablesInjected => ({
        hooks: { presentedOpen: opener.state, presentedHost: opener.host },
        reloadPresentedHost: () => opener.loadHost(),
        openPresented: (session, seq, index, action) => opener.open(session, seq, index, action),
        locateFile: producedLocator(ctx, opener, sessionId, t),
      }),
    }, Deliverables),
  )
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(
    { name: 'tool.call.toolview', key: 'present', locale: NS }, PresentRow,
  ))
  // The prose side of the same vocabulary: the chat view reaches this face
  // via ctx.get, so its absence — this plugin composed out — is the off state.
  const t = ctx.locale.bind(NS)
  const mentions: ChatFileMentions = {
    forClosing(owner, sessionId) {
      // Same claim test the turn-tail chain entry runs: no produced files,
      // no vocabulary — the two surfaces agree by construction.
      const paths = selectProducedFiles(owner)
      const presented = presentedForClosing(owner)
      if (paths === null && presented.length === 0) return undefined
      const deliveries = new Map(presented.map(file => [file.path, file]))
      return producedFileMentions([...new Set([...paths ?? [], ...deliveries.keys()])], (path) => {
        const file = deliveries.get(path)
        if (file === undefined) owner.openFile(path)
        else void opener.open(sessionId, file.seq, file.index)
      }, path => t(deliveries.has(path) ? 'presented.open' : 'produced.open', { name: path }),
      producedLocator(ctx, opener, sessionId, t))
    },
  }
  ctx.provide('chatFileMentions', mentions)
}

/**
 * Build the folder gesture shared by every surface that names a produced file.
 *
 * Naming a path is not a way to reach it: a reader who wants the folder around a
 * file gets a file-manager reveal, offered wherever that file is named.
 *
 * The desktop metadata is asked for by the delivery card, and only for a turn
 * that declared `present` files. A turn whose files were merely produced never
 * loads it, so an unloaded Host means "not asked yet", not "no desktop": the
 * gesture is withheld only from a Host that has answered and declined. Requiring
 * the metadata up front left every produced-only turn with no folder action.
 * @param ctx - client root context, for the two Remote calls.
 * @param opener - the presented-file controller owning the Host snapshot.
 * @param sessionId - the viewed Session, whose workspace scope resolves the path.
 * @param t - the dictionary bound to this plugin's namespace.
 * @returns the locator, or undefined where the Host reports no desktop.
 */
function producedLocator(
  ctx: ClientContext,
  opener: PresentedOpenController,
  sessionId: SessionId,
  t: (key: 'produced.reveal' | 'produced.openLocation', values: { name: string }) => string,
): ((path: string) => { reveal: () => Promise<boolean>; label: string }) | undefined {
  const host = opener.host.getSnapshot()
  // Only a Host that reports no desktop withholds the gesture. An unnamed file
  // manager is not that refusal: the delivery card falls back to opening the
  // containing folder there, so this face must offer the same. Reading
  // `fileManager` as a second condition left delivered cards working while every
  // prose mention silently had no folder action at all.
  if (host !== null && host !== 'error' && !host.available) return undefined
  const fileManager = host === null || host === 'error' ? null : host.fileManager
  return path => ({
    reveal: () => revealOnDesktop(ctx, sessionId, path),
    // A Host that names the folder itself opens differently from one that only
    // knows a generic file manager, so the label follows what the Host reports;
    // an unnamed manager means the containing folder, matching the card.
    label: t(fileManager === null || fileManager === 'directory' ? 'produced.openLocation' : 'produced.reveal', { name: path }),
  })
}

/**
 * Ask the Host to show one produced file in its file manager.
 *
 * The reveal needs the file's absolute path, which only the Host knows: the
 * token is workspace-relative. A refused stat sends nothing, because a reveal
 * the Host cannot resolve would land the reader in the wrong folder.
 * @param sessionId - the viewed Session owning the file's workspace scope.
 * @param path - the produced path, as the Turn recorded it.
 * @returns whether the Host reported that the desktop opened a window.
 */
async function revealOnDesktop(ctx: ClientContext, sessionId: SessionId, path: string): Promise<boolean> {
  const signal = AbortSignal.timeout(REVEAL_TIMEOUT_MS)
  // Every Host reply is read for `opened`: the chip tells the reader what happened
  // instead of leaving a gesture that may open nothing entirely silent.
  const open = async (absolute: string): Promise<boolean> => {
    const result = await ctx.remote.session
      .openWorkspacePath({ path: absolute, action: 'reveal' }, signal)
      .catch(() => null)
    return result !== null && result.ok && result.value.opened
  }
  try {
    // An absolute path already names what the Host needs; asking the workspace to
    // resolve it again can only fail, and a failed stat used to end the gesture in
    // silence — the reader saw a menu item that did nothing at all.
    if (isAbsolutePath(path)) return await open(path)
    const stat = await ctx.remote.workspaceFiles.stat(sessionId, path, signal)
    if (stat.ok) return await open(stat.value.absolutePath)
    // The file may be gone since the Turn that named it. Its folder is still the
    // answer to "show me where this lives", so fall back to the directory.
    const folder = await ctx.remote.workspaceFiles.stat(sessionId, dirname(path), signal)
    return folder.ok ? await open(folder.value.absolutePath) : false
  } catch { return false }
}

/**
 * Whether a recorded path is already absolute.
 *
 * Covers both Windows drive paths and UNC shares, because a Session may have been
 * recorded on either and the Host cannot resolve a relative token on its own.
 * @param path - the path a Turn recorded.
 * @returns whether the Host can use the path as given.
 */
function isAbsolutePath(path: string): boolean {
  return /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(path)
}

/** Bound on one reveal gesture, so a hung Host cannot strand the request. */
const REVEAL_TIMEOUT_MS = 15_000
