/**
 * Native opening for rows the sidebar has no renderer of its own for.
 *
 * A Word document is not UTF-8, so the plain-text fallback refuses to read it and
 * a preview tab could only report that failure; archives are the same. Rows in
 * that set go to the operating system instead: the Host hands the path to the
 * desktop's own file association (`session.openWorkspacePath`), so Word opens the
 * `.docx` and the archive tool opens the `.zip`.
 *
 * Two decisions live here and nowhere else: which names the desktop owns
 * ({@link opensNatively}) and what one gesture does
 * ({@link NativeOpenController}). The controller resolves the row's absolute
 * path through `workspaceFiles.stat` first, because the opener is handed a path
 * and resolves nothing itself.
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ClientRemote } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Extensions whose files are document containers or archives: binary formats the
 * sidebar has no renderer for, and which a desktop application opens as its own
 * document. Text-shaped formats are deliberately absent — a `.csv`, a `.json`, a
 * `.log` all preview as text, so the tree keeps opening them in the pane.
 */
export const NATIVE_OPEN_EXTENSIONS = [
  // Word processing
  'doc', 'docx', 'docm', 'dot', 'dotx', 'dotm', 'rtf',
  // Spreadsheets
  'xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx',
  // Presentations
  'ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'pot', 'potx',
  // OpenDocument and iWork containers
  'odt', 'ods', 'odp', 'ott', 'ots', 'otp', 'pages', 'numbers', 'key',
  // Archives
  'zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz',
] as const

/** {@link NATIVE_OPEN_EXTENSIONS} as a membership test. */
const DESKTOP_OWNED = new Set<string>(NATIVE_OPEN_EXTENSIONS)

/**
 * Whether one name belongs to a desktop application.
 *
 * The test is the last extension only, case-insensitively: `Report.DOCX` is a
 * Word document, and a trailing dot or a leading-dot dotfile is not.
 * @param name - a row's basename, with or without its directories.
 * @returns true when the sidebar has no renderer for this name.
 */
export function opensNatively(name: string): boolean {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return false
  return DESKTOP_OWNED.has(name.slice(dot + 1).toLowerCase())
}

/** What one gesture is doing, as its row draws it. */
export type NativeOpenPhase = 'opening' | 'revealing' | 'failed'

/** One row's gesture state. */
export interface NativeOpenEntry {
  readonly phase: NativeOpenPhase
  /** The Host's own wording behind a failed gesture; the row shows it as a tooltip. */
  readonly message?: string
}

/**
 * Per-row gesture state, keyed by the row's absolute path.
 *
 * Only a gesture in flight or a failure has an entry: a gesture the desktop
 * accepted clears its own, because the application that came up is the receipt.
 */
export type NativeOpenState = Readonly<Record<string, NativeOpenEntry | undefined>>

/**
 * The slice of the Client Remote face native opening calls: the row's verified
 * absolute path, whether this deployment has a desktop at all, and the opener.
 */
export interface NativeOpenRemote {
  readonly workspaceFiles: Pick<ClientRemote['workspaceFiles'], 'stat'>
  readonly session: Pick<ClientRemote['session'], 'canOpenWorkspacePath' | 'openWorkspacePath'>
}

/**
 * Owns the once-per-page desktop question and the two row gestures.
 *
 * State publishes through uSES-safe stores, so every open tree — and every tab
 * of them — draws one truth about a path.
 */
export class NativeOpenController {
  /** Whether the Host can hand a path to a desktop; null until it answered. */
  readonly available: SnapshotStore<boolean | null> = createSnapshotStore<boolean | null>(null)

  /** Gesture state, keyed by absolute path. */
  readonly state: SnapshotStore<NativeOpenState> = createSnapshotStore<NativeOpenState>({})

  private asked: Promise<void> | undefined

  /**
   * @param remote - the Client Remote face carrying `workspaceFiles` and `session`.
   */
  constructor(private readonly remote: NativeOpenRemote) {}

  /**
   * Ask once per page whether a desktop opener exists; concurrent calls share it.
   * A refused or failed call reads as no opener, which hides every row action
   * rather than offering one that cannot work.
   * @returns after availability is published.
   */
  load(): Promise<void> {
    this.asked ??= this.ask()
    return this.asked
  }

  /**
   * Open one row in the desktop's own application.
   * @param sessionId - the Session whose workspace resolves a relative path.
   * @param path - the row's absolute path.
   * @param signal - the tab record's lifetime.
   * @returns after the gesture settles.
   */
  open(sessionId: SessionId, path: string, signal: AbortSignal): Promise<void> {
    return this.run(sessionId, path, signal, 'open')
  }

  /**
   * Show one row in the desktop's file manager, selected.
   * @param sessionId - the Session whose workspace resolves a relative path.
   * @param path - the row's absolute path.
   * @param signal - the tab record's lifetime.
   * @returns after the gesture settles.
   */
  reveal(sessionId: SessionId, path: string, signal: AbortSignal): Promise<void> {
    return this.run(sessionId, path, signal, 'reveal')
  }

  private async ask(): Promise<void> {
    try {
      const result = await this.remote.session.canOpenWorkspacePath()
      this.available.set(result.ok && result.value)
    } catch {
      this.available.set(false)
    }
  }

  private async run(
    sessionId: SessionId,
    path: string,
    signal: AbortSignal,
    action: 'open' | 'reveal',
  ): Promise<void> {
    const inFlight: NativeOpenPhase = action === 'reveal' ? 'revealing' : 'opening'
    if (this.state.getSnapshot()[path]?.phase === inFlight) return
    this.write(path, { phase: inFlight })
    try {
      // The opener receives a path and resolves nothing, so the row's path is
      // resolved by the endpoint that owns the workspace first.
      const stat = await this.remote.workspaceFiles.stat(sessionId, path, signal)
      if (!stat.ok) {
        this.write(path, { phase: 'failed', message: stat.error.message })
        return
      }
      const request = action === 'reveal'
        ? { path: stat.value.absolutePath, action: 'reveal' as const }
        : { path: stat.value.absolutePath }
      const result = await this.remote.session.openWorkspacePath(request, signal)
      this.write(path, result.ok ? undefined : { phase: 'failed', message: result.error.message })
    } catch {
      // Only cancellation rejects here, and a cancelled record has no row left to write.
      this.write(path, undefined)
    }
  }

  private write(path: string, entry: NativeOpenEntry | undefined): void {
    const next: Record<string, NativeOpenEntry | undefined> = {}
    for (const [key, value] of Object.entries(this.state.getSnapshot())) {
      if (key !== path) next[key] = value
    }
    if (entry !== undefined) next[path] = entry
    this.state.set(next)
  }
}
