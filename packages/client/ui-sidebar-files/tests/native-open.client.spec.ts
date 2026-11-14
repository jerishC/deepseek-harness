/**
 * The desktop half: which names it owns, and what one gesture does.
 *
 * The policy is a pure name test, so it is checked table-wise. The controller's
 * contract is its sequence — the once-per-page desktop question, the path
 * resolved before the opener sees it, the reveal action spelled out, and the
 * three ways a gesture can end: accepted (the row goes quiet), refused by the
 * Host (the row keeps the reason), or cancelled (the row goes quiet, because its
 * record is gone).
 */
import { describe, expect, it, vi } from 'vitest'
import type { ClientRemote } from '@deepseek-ai/dsh-api-remotes/client'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { NativeOpenController, opensNatively } from '../src/client/native-open.ts'

const SESSION = 's-1' as SessionId
const PATH = '/work/app/Report.docx'

/** The Remote slice native opening calls, as recording mocks. */
function remote() {
  return {
    workspaceFiles: {
      stat: vi.fn<ClientRemote['workspaceFiles']['stat']>(
        () => Promise.resolve({ ok: true, value: { absolutePath: 'C:\\work\\Report.docx', version: 'v1' } }),
      ),
    },
    session: {
      canOpenWorkspacePath: vi.fn<ClientRemote['session']['canOpenWorkspacePath']>(
        () => Promise.resolve({ ok: true, value: true }),
      ),
      openWorkspacePath: vi.fn<ClientRemote['session']['openWorkspacePath']>(
        () => Promise.resolve({ ok: true, value: { opened: true } }),
      ),
    },
  }
}

describe('opensNatively', () => {
  it('owns documents and archives, by the last extension, case-insensitively', () => {
    for (const name of ['Report.docx', 'REPORT.DOC', 'budget.xlsx', 'deck.pptx', 'notes.odt', 'bundle.tar.gz', 'x.7z']) {
      expect(opensNatively(name), name).toBe(true)
    }
  })

  it('leaves text-shaped and renderable formats to the pane', () => {
    for (const name of ['README.md', 'data.csv', 'app.ts', 'shot.png', 'paper.pdf', 'index.html', 'notes']) {
      expect(opensNatively(name), name).toBe(false)
    }
  })

  it('is not fooled by a dotfile, a trailing dot, or a fragment of the name', () => {
    expect(opensNatively('.docx')).toBe(false)
    expect(opensNatively('report.')).toBe(false)
    expect(opensNatively('docx')).toBe(false)
    expect(opensNatively('report.docx.txt')).toBe(false)
  })

  it('reads the basename of a path the same as a bare name', () => {
    expect(opensNatively('/work/app/docs/Report.docx')).toBe(true)
  })
})

describe('NativeOpenController', () => {
  it('asks the Host once whether a desktop exists, and publishes a failed ask as no opener', async () => {
    const net = remote()
    const controller = new NativeOpenController(net)
    expect(controller.available.getSnapshot()).toBeNull()
    await Promise.all([controller.load(), controller.load()])
    expect(net.session.canOpenWorkspacePath).toHaveBeenCalledTimes(1)
    expect(controller.available.getSnapshot()).toBe(true)
    await controller.load()
    expect(net.session.canOpenWorkspacePath).toHaveBeenCalledTimes(1)

    const refused = remote()
    refused.session.canOpenWorkspacePath.mockResolvedValue({
      ok: false, error: new RemoteError('gateway/bad-request', 'no channel', {}),
    })
    const offline = new NativeOpenController(refused)
    await offline.load()
    expect(offline.available.getSnapshot()).toBe(false)
  })

  it('resolves the row through stat and opens the absolute path, then leaves the row quiet', async () => {
    const net = remote()
    const controller = new NativeOpenController(net)
    const signal = new AbortController().signal
    await controller.open(SESSION, PATH, signal)
    expect(net.workspaceFiles.stat).toHaveBeenCalledWith(SESSION, PATH, signal)
    expect(net.session.openWorkspacePath).toHaveBeenCalledWith({ path: 'C:\\work\\Report.docx' }, signal)
    expect(controller.state.getSnapshot()).toEqual({})
  })

  it('asks the Host to reveal, spelling the action out', async () => {
    const net = remote()
    const controller = new NativeOpenController(net)
    const signal = new AbortController().signal
    await controller.reveal(SESSION, PATH, signal)
    expect(net.session.openWorkspacePath).toHaveBeenCalledWith(
      { path: 'C:\\work\\Report.docx', action: 'reveal' },
      signal,
    )
    expect(controller.state.getSnapshot()).toEqual({})
  })

  it('keeps a failed stat on the row, and never reaches the opener', async () => {
    const net = remote()
    net.workspaceFiles.stat.mockResolvedValue({
      ok: false, error: new RemoteError('workspace-file/not-found', 'gone', { path: PATH }),
    })
    const controller = new NativeOpenController(net)
    await controller.open(SESSION, PATH, new AbortController().signal)
    expect(controller.state.getSnapshot()[PATH]).toEqual({ phase: 'failed', message: 'gone' })
    expect(net.session.openWorkspacePath).not.toHaveBeenCalled()
  })

  it('keeps the Host\'s own words when the opener refuses', async () => {
    const net = remote()
    net.session.openWorkspacePath.mockResolvedValue({
      ok: false, error: new RemoteError('gateway/internal', 'path open failed: no association', {}),
    })
    const controller = new NativeOpenController(net)
    await controller.reveal(SESSION, PATH, new AbortController().signal)
    expect(controller.state.getSnapshot()[PATH]).toEqual({
      phase: 'failed', message: 'path open failed: no association',
    })
  })

  it('ignores a second gesture while the first is still out, and clears the row on a later success', async () => {
    const net = remote()
    let release: ((value: Awaited<ReturnType<ClientRemote['workspaceFiles']['stat']>>) => void) | undefined
    net.workspaceFiles.stat.mockImplementation(() => new Promise((resolve) => { release = resolve }))
    const controller = new NativeOpenController(net)
    const signal = new AbortController().signal
    const first = controller.open(SESSION, PATH, signal)
    expect(controller.state.getSnapshot()[PATH]).toEqual({ phase: 'opening' })
    await controller.open(SESSION, PATH, signal)
    expect(net.workspaceFiles.stat).toHaveBeenCalledTimes(1)
    release?.({ ok: true, value: { absolutePath: 'C:\\work\\Report.docx', version: 'v1' } })
    await first
    expect(controller.state.getSnapshot()[PATH]).toBeUndefined()

    // A failure stays until the next gesture replaces it, then a success clears it.
    net.workspaceFiles.stat.mockResolvedValue({
      ok: false, error: new RemoteError('workspace-file/not-found', 'gone', { path: PATH }),
    })
    await controller.open(SESSION, PATH, signal)
    expect(controller.state.getSnapshot()[PATH]?.phase).toBe('failed')
    net.workspaceFiles.stat.mockResolvedValue({
      ok: true, value: { absolutePath: 'C:\\work\\Report.docx', version: 'v2' },
    })
    await controller.open(SESSION, PATH, signal)
    expect(controller.state.getSnapshot()[PATH]).toBeUndefined()
  })

  it('clears the row when the gesture is cancelled with its record', async () => {
    const net = remote()
    net.workspaceFiles.stat.mockRejectedValue(new DOMException('aborted', 'AbortError'))
    const controller = new NativeOpenController(net)
    await controller.open(SESSION, PATH, new AbortController().signal)
    expect(controller.state.getSnapshot()[PATH]).toBeUndefined()
  })

  it('keys state by path, so two rows do not share one gesture', async () => {
    const net = remote()
    net.workspaceFiles.stat.mockResolvedValue({
      ok: false, error: new RemoteError('workspace-file/not-found', 'gone', { path: PATH }),
    })
    const controller = new NativeOpenController(net)
    const signal = new AbortController().signal
    await controller.open(SESSION, PATH, signal)
    expect(Object.keys(controller.state.getSnapshot())).toEqual([PATH])
  })
})
