/** Register the Tool call tree, details renderer, and built-in atomic views. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { RemoteHostFacts } from '@deepseek-ai/dsh-api-remotes/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { expandHome } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { ToolCallTree } from './tool/ToolCallTree.tsx'
import { CONVERSATION_NS as NS } from './locale.ts'
import { askQuestionToolview } from './tool/toolviews/ask-question-row.tsx'
import { bashToolviewSample } from './tool/toolviews/bash-sample.tsx'
import { fileMutationToolview } from './tool/toolviews/file-mutation-row.tsx'
import { readToolview } from './tool/toolviews/read-row.tsx'
import { readImageToolview } from './tool/toolviews/read-image-row.tsx'
import { searchToolview } from './tool/toolviews/search-row.tsx'
import { todoToolview } from './tool/toolviews/todo-row.tsx'
import { webToolview } from './tool/toolviews/web-row.tsx'

/** Required services: the slot registry, the Remote face for the Host home used by POSIX `~`, and the reveal leaf. */
export const inject = ['slots', 'remote', 'remote.session']

/** Bound on one reveal gesture, so a hung Host cannot strand the request. */
const REVEAL_TIMEOUT_MS = 15_000

/**
 * Mount the whole-Tool renderers and built-in atomic Tool registrations.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  const hostInfo: HostObservable<RemoteHostFacts> = {
    getSnapshot: () => ctx.remote.$host,
    subscribe: listener => ctx.on('connection/reset', listener),
  }
  // Tool rows already carry absolute paths (the cwd is resolved before render),
  // so the reveal needs no workspace lookup: the Host opens the path it is given.
  // Context rows do name files as `~/.dsh/…`, which only the Host home can turn
  // into something openable.
  const revealFile = async (path: string): Promise<boolean> => {
    // The connections' host facts land after mount, so the read is guarded even
    // though the declared type says they are always there.
    const host = (ctx.remote as { $host?: { home?: string } }).$host
    const target = expandHome(path, host?.home)
    // The Host answers whether the desktop opened anything, and the row reports
    // that answer to the reader instead of leaving the gesture silent.
    const result = await ctx.remote.session
      .openWorkspacePath({ path: target, action: 'reveal' }, AbortSignal.timeout(REVEAL_TIMEOUT_MS))
      .catch(() => null)
    return result !== null && result.ok && result.value.opened
  }
  const toolInject = () => ({ hooks: { hostInfo }, revealFile })
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node',
    key: 'tool-call',
    locale: NS,
    children: {
      'tool.call.toolview': { kind: 'keyed', scope: 'session' },
    },
    inject: toolInject,
  }, ToolCallTree))

  ctx.plugin(bashToolviewSample)
  ctx.plugin(readToolview)
  ctx.plugin(readImageToolview)
  ctx.plugin(fileMutationToolview)
  ctx.plugin(searchToolview)
  ctx.plugin(webToolview)
  ctx.plugin(todoToolview)
  ctx.plugin(askQuestionToolview)
}
