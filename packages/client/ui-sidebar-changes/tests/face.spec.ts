/**
 * The window's asynchronous half against a scripted read.
 *
 * The face's contract is what reaches the store and when: a row is `loading`
 * before its read settles and `ready` after, a read that settles after the owner's
 * signal aborted or after the same row was selected again writes nothing, the
 * endpoint's own codes become the pane's benign outcomes instead of failures, and
 * the two desktop gestures resolve the Host path before asking the Host to open
 * it.
 */
import { describe, expect, it, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { ClientRemote, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { WorkspaceFileBytes } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit'
import { DesktopAvailability, MAX_PREVIEW_LINES, changesFace, decodePreview } from '../src/client/face.ts'
import type { ChangesRemote } from '../src/client/face.ts'
import { createChangesStore } from '../src/client/store.ts'

const SESSION = 's-1' as SessionId
const TAB = 'tab-1' as TabId
const PATH = '/work/app/src/a.ts'

/** One complete workspace read of `text`. */
function bytesOf(text: string): WorkspaceFileBytes {
  return {
    absolutePath: PATH,
    version: 'v1',
    data: Buffer.from(text, 'utf8').toString('base64'),
    offset: 0,
    eof: true,
  }
}

/** The Remote slice, with hand-settled reads. */
function remote() {
  const pending: Array<(result: RemoteResult<WorkspaceFileBytes>) => void> = []
  const readAll = vi.fn<ClientRemote['workspaceFiles']['readAll']>(() =>
    new Promise((resolve) => { pending.push(resolve) }))
  const stat = vi.fn<ClientRemote['workspaceFiles']['stat']>(
    (_scope, path) => Promise.resolve({ ok: true, value: { absolutePath: path, version: 'v1' } }),
  )
  const openWorkspacePath = vi.fn<ClientRemote['session']['openWorkspacePath']>(
    () => Promise.resolve({ ok: true, value: { opened: true } }),
  )
  const canOpenWorkspacePath = vi.fn<ClientRemote['session']['canOpenWorkspacePath']>(
    () => Promise.resolve({ ok: true, value: true }),
  )
  const slice: ChangesRemote = {
    workspaceFiles: { readAll, stat },
    session: { canOpenWorkspacePath, openWorkspacePath },
  }
  const settle = async (result: RemoteResult<WorkspaceFileBytes>): Promise<void> => {
    pending.shift()?.(result)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }
  return { slice, readAll, stat, openWorkspacePath, canOpenWorkspacePath, settle, outstanding: () => pending.length }
}

function mount() {
  const host = remote()
  const instance = createChangesStore().create()
  instance.actions.start(TAB)
  const desktop = new DesktopAvailability(host.slice)
  const face = changesFace(host.slice, desktop)(SESSION, instance.actions)
  return { ...host, face, desktop, snapshot: () => instance.getSnapshot().byTab[TAB] }
}

describe('changesFace.select', () => {
  it('selects the row, marks it loading, then records the decoded text', async () => {
    const { face, readAll, settle, snapshot } = mount()
    const controller = new AbortController()
    face.select(TAB, PATH, controller.signal)
    expect(snapshot()?.selected).toBe(PATH)
    expect(snapshot()?.previews[PATH]).toEqual({ kind: 'loading' })
    expect(readAll).toHaveBeenCalledWith(SESSION, PATH, controller.signal)
    await settle({ ok: true, value: bytesOf('let a = 1\n') })
    expect(snapshot()?.previews[PATH]).toEqual({ kind: 'ready', text: 'let a = 1\n', truncated: false })
  })

  it('records binary bytes as binary rather than replacement characters', async () => {
    const { face, settle, snapshot } = mount()
    const controller = new AbortController()
    face.select(TAB, PATH, controller.signal)
    const binary = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]).toString('base64')
    await settle({ ok: true, value: { ...bytesOf(''), data: binary } })
    expect(snapshot()?.previews[PATH]).toEqual({ kind: 'binary' })
  })

  it('turns an oversized file and a non-file into the pane\'s own outcomes', async () => {
    const first = mount()
    const controller = new AbortController()
    first.face.select(TAB, PATH, controller.signal)
    await first.settle({ ok: false, error: new RemoteError('workspace-file/too-large', 'big', { path: PATH, limit: 1 }) })
    expect(first.snapshot()?.previews[PATH]).toEqual({ kind: 'tooLarge' })

    const second = mount()
    second.face.select(TAB, PATH, controller.signal)
    await second.settle({
      ok: false,
      error: new RemoteError('workspace-file/not-regular-file', 'a directory', { path: PATH, kind: 'directory' }),
    })
    expect(second.snapshot()?.previews[PATH]).toEqual({ kind: 'directory' })
  })

  it('keeps any other failure as itself, so the pane can repeat the Host\'s words', async () => {
    const { face, settle, snapshot } = mount()
    const controller = new AbortController()
    face.select(TAB, PATH, controller.signal)
    const error = new RemoteError('workspace-file/not-found', 'gone', { path: PATH })
    await settle({ ok: false, error })
    expect(snapshot()?.previews[PATH]).toEqual({ kind: 'failed', failure: error })
  })

  it('writes nothing for a read that settles after a newer one for the same row', async () => {
    const { face, settle, snapshot } = mount()
    const controller = new AbortController()
    face.select(TAB, PATH, controller.signal)
    face.select(TAB, PATH, controller.signal)
    await settle({ ok: true, value: bytesOf('stale\n') })
    expect(snapshot()?.previews[PATH]).toEqual({ kind: 'loading' })
    await settle({ ok: true, value: bytesOf('fresh\n') })
    expect(snapshot()?.previews[PATH]).toEqual({ kind: 'ready', text: 'fresh\n', truncated: false })
  })

  it('asks for nothing once the owner\'s signal aborted', () => {
    const { face, readAll } = mount()
    const controller = new AbortController()
    controller.abort()
    face.select(TAB, PATH, controller.signal)
    expect(readAll).not.toHaveBeenCalled()
  })
})

describe('changesFace native gestures', () => {
  it('resolves the Host path before asking the Host to open it', async () => {
    const { face, stat, openWorkspacePath } = mount()
    const controller = new AbortController()
    face.openNative(PATH, controller.signal)
    await Promise.resolve()
    await Promise.resolve()
    expect(stat).toHaveBeenCalledWith(SESSION, PATH, controller.signal)
    expect(openWorkspacePath).toHaveBeenCalledWith({ path: PATH }, controller.signal)
  })

  it('asks to reveal rather than open, and stops when the file cannot be resolved', async () => {
    const first = mount()
    const controller = new AbortController()
    first.face.revealNative(PATH, controller.signal)
    await Promise.resolve()
    await Promise.resolve()
    expect(first.openWorkspacePath).toHaveBeenCalledWith({ path: PATH, action: 'reveal' }, controller.signal)

    const second = mount()
    second.stat.mockResolvedValueOnce({ ok: false, error: new RemoteError('workspace-file/not-found', 'gone', { path: PATH }) })
    second.face.openNative(PATH, controller.signal)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(second.openWorkspacePath).not.toHaveBeenCalled()
  })
})

describe('DesktopAvailability', () => {
  it('asks once, publishes the answer, and reads a refusal as no desktop', async () => {
    const refused = remote()
    refused.canOpenWorkspacePath.mockResolvedValue({ ok: true, value: false })
    const desktop = new DesktopAvailability(refused.slice)
    expect(desktop.getSnapshot()).toBeNull()
    const seen: Array<boolean | null> = []
    desktop.subscribe(() => { seen.push(desktop.getSnapshot()) })
    await Promise.all([desktop.load(), desktop.load()])
    expect(refused.canOpenWorkspacePath).toHaveBeenCalledTimes(1)
    expect(desktop.getSnapshot()).toBe(false)
    expect(seen).toEqual([false])
  })

  it('reads a thrown call as no desktop', async () => {
    const broken = remote()
    broken.canOpenWorkspacePath.mockRejectedValue(new Error('offline'))
    const desktop = new DesktopAvailability(broken.slice)
    await desktop.load()
    expect(desktop.getSnapshot()).toBe(false)
  })
})

describe('decodePreview', () => {
  it('decodes UTF-8 including multi-byte text', () => {
    expect(decodePreview(Buffer.from('中文 ok', 'utf8').toString('base64')))
      .toEqual({ kind: 'text', text: '中文 ok', truncated: false })
  })

  it('cuts a file longer than the render cap and says it did', () => {
    const text = Array.from({ length: MAX_PREVIEW_LINES + 5 }, (_, index) => `line ${index}`).join('\n')
    const read = decodePreview(Buffer.from(text, 'utf8').toString('base64'))
    expect(read.kind).toBe('text')
    if (read.kind !== 'text') return
    expect(read.truncated).toBe(true)
    expect(read.text.split('\n')).toHaveLength(MAX_PREVIEW_LINES)
    expect(read.text.startsWith('line 0\n')).toBe(true)
  })
})
