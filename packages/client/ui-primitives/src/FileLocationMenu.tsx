import { useCallback, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { Menu } from './Menu.tsx'
import { Toast } from './Toast.tsx'

/**
 * What a reveal gesture reports back.
 *
 * Only `false` is a failure answer, so a gesture that cannot tell (or an older
 * caller returning nothing) stays quiet instead of raising a false alarm.
 */
export type FileRevealResult = unknown

/** One reveal gesture the menu can offer. */
export type FileReveal = (() => FileRevealResult)

/** Localized copy for the banner a reveal raises when its outcome is reported. */
export interface FileRevealNotice {
  readonly ok: string
  readonly failed: string
}

/**
 * Raise a banner once a reveal settles.
 *
 * A reveal leaves the browser: the folder opens in another window, so the page
 * itself shows no change. Without a word from the page, a reader whose desktop
 * put that window behind them — or whose page is running an older bundle —
 * cannot tell a working gesture from a dead one.
 * @param notice - localized copy; absent where the surface offers no banner.
 * @returns the settled callback and the banner node to render.
 */
function useRevealNotice(notice: FileRevealNotice | undefined): {
  settle: (run: FileReveal) => void
  node: ReactNode
} {
  const [banner, setBanner] = useState<{ seq: number; text: string } | null>(null)
  const settle = useCallback((run: FileReveal): void => {
    if (notice === undefined) { void run(); return }
    void (async () => {
      let text = notice.ok
      try {
        if (await run() === false) text = notice.failed
      } catch { text = notice.failed }
      setBanner(previous => ({ seq: (previous?.seq ?? 0) + 1, text }))
    })()
  }, [notice])
  const node = banner === null ? null : (
    <Toast key={banner.seq} text={banner.text} holdMs={1600} onDone={() => { setBanner(null) }} />
  )
  return { settle, node }
}

/** Props a chip spreads onto the element that opens the file. */
export interface FileLocationTrigger {
  onContextMenu?: (event: MouseEvent) => void
}

/**
 * Attach a file-manager location menu to a file chip.
 *
 * A chip that only offers left-click-to-open leaves a reader who wants the
 * folder around the file with nothing: the pointer path is a tooltip, not an
 * action. This wraps the chip in a pointer-anchored menu carrying the reveal
 * gesture, so the address a chip shows can also be reached.
 *
 * The anchor arrives as a render prop rather than a node because the
 * right-click handler has to sit on the real interactive element: a wrapping
 * span would need `preventDefault` on a capture path and would leave the
 * browser's own menu in place whenever an inner element stopped the event.
 * @param props.reveal - the gesture, absent where the page has no file manager.
 * @param props.revealLabel - localized action text, already naming the file.
 * @param props.notice - localized banner copy raised once the gesture settles.
 * @param props.children - receives the handler to spread on the chip.
 * @returns the anchored chip, or the bare chip when no gesture exists.
 */
export function FileLocationMenu({ reveal, revealLabel, notice, children }: {
  reveal: FileReveal | undefined
  revealLabel: string
  notice?: FileRevealNotice | undefined
  children: (trigger: FileLocationTrigger) => ReactNode
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const { settle, node } = useRevealNotice(notice)
  // No gesture means no menu: a right-click that opens an empty card is worse
  // than the browser's own menu, and the chip keeps working as a link.
  if (reveal === undefined) return <>{children({})}</>
  return (
    <>
      <Menu
        open={at !== null}
        onClose={() => { setAt(null) }}
        items={[{ id: 'reveal', label: revealLabel }]}
        onSelect={(id) => {
          setAt(null)
          if (id === 'reveal') settle(reveal)
        }}
        // Portal + explicit rect: the pointer position, not the chip box, is
        // where a context menu belongs, and a long path keeps the chip narrow
        // near the viewport edge where an in-place list would be clipped.
        portal
        autoFocus
        getAnchorRect={() => (at === null ? null : new DOMRect(at.x, at.y, 0, 0))}
        anchor={children({
          onContextMenu: (event: MouseEvent) => {
            event.preventDefault()
            setAt({ x: event.clientX, y: event.clientY })
          },
        })}
      />
      {node}
    </>
  )
}

/**
 * Whether a token is worth offering a folder for.
 *
 * Deliberately conservative: a bare word with a slash happens in prose all the
 * time, so a candidate must look like something the Host could open — a drive
 * path, a UNC share, a POSIX path, or a relative path that ends in an extension.
 * @param token - the text under the pointer.
 * @returns whether the token names a file rather than ordinary words.
 */
export function looksLikePath(token: string): boolean {
  // Prose wraps a path in whatever punctuation the sentence uses, including the
  // full-width brackets Chinese text prefers, so both edges are trimmed first.
  const value = token.trim().replace(/^[(`'"<[（『「【《〈“‘]+|[)`'"\]>,.;:）』」】》〉”’]+$/g, '')
  if (value === '' || value.length > 400 || /\s/.test(value)) return false
  if (/^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\]/.test(value)) return true
  if (value.startsWith('/') && value.includes('/', 1)) return true
  return /[\\/]/.test(value) && /\.[A-Za-z0-9]{1,8}$/.test(value)
}

/**
 * Substitute the Host home for a leading `~`.
 *
 * Session context rows name files as `~/.dsh/AGENTS.md`, which no Host call can
 * open: the opener takes an absolute path and knows nothing about shell shorthand.
 * The Host already reports its home, so the shorthand is expanded before the path
 * leaves the browser.
 * @param path - a path that may start with `~`.
 * @param home - the Host home, when the connection has reported one.
 * @returns the path as the Host can open it, unchanged when it has no `~`.
 */
export function expandHome(path: string, home: string | undefined): string {
  if (home === undefined || home === '') return path
  if (path !== '~' && !path.startsWith('~/') && !path.startsWith('~\\')) return path
  const suffix = path.slice(1).replace(/^[\\/]/, '')
  const expanded = suffix === '' ? home : `${home.replace(/[\\/]+$/, '')}/${suffix}`
  // Explorer wants separators its own way, and mixing them in one path is how a
  // reveal silently lands on nothing.
  return /^[A-Za-z]:|^\\\\/.test(expanded) ? expanded.replace(/\//g, '\\') : expanded
}

/**
 * Text that could hold a path, from any plausible start to the next delimiter.
 *
 * A row often prints more than the path — tool arguments are raw JSON, so the
 * caret can land inside `{"file_path":"F:\\…","limit":60}`. Matching candidate
 * runs first and then filtering them keeps the answer a path instead of the
 * whole argument blob.
 */
const PATH_CANDIDATE = /(?:[A-Za-z]:[\\/]|\\\\|\/|[\w.@~-]+[\\/])[^\s"'`*?<>|(){}[\],;]*/g

/** The path run that contains a caret offset, if any. */
function pathAtOffset(text: string, offset: number): string | undefined {
  for (const match of text.matchAll(PATH_CANDIDATE)) {
    const start = match.index
    const end = start + match[0].length
    if (offset < start || offset > end) continue
    if (looksLikePath(match[0])) return match[0]
  }
  return undefined
}

/**
 * The path named by whatever the pointer is over.
 *
 * An explicit `data-file-path` wins, because that row already knows which file it
 * describes. Otherwise the text under the cursor decides, which is what makes a
 * plain path in prose or in a trajectory row work without every renderer having
 * to mark itself up.
 * @param event - the context-menu event carrying the pointer position.
 * @returns the path to offer, or undefined when the pointer is not on one.
 */
export function pathAtPointer(event: MouseEvent): string | undefined {
  const target = event.target
  if (target instanceof Element) {
    const declared = target.closest('[data-file-path]')?.getAttribute('data-file-path')
    if (declared !== null && declared !== undefined && declared !== '') return declared
    const titled = target.closest('[title]')?.getAttribute('title') ?? ''
    if (looksLikePath(titled)) return titled
  }
  return textPathAt(event.clientX, event.clientY)
}

/** The path at a viewport point, resolved through whichever caret API exists. */
function textPathAt(x: number, y: number): string | undefined {
  const point = caretPoint(x, y)
  return point === null ? undefined : pathAtOffset(point.text, point.offset)
}

/**
 * The caret lookup a document may expose.
 *
 * Declared here rather than read off `Document` because the two spellings live in
 * different engines and one of them is deprecated in the current lib types.
 */
interface CaretDocument {
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  caretRangeFromPoint?: (x: number, y: number) => Range | null
}

/** The text node and offset under a viewport point, from either caret API. */
function caretPoint(x: number, y: number): { text: string; offset: number } | null {
  const caretDocument = globalThis.document as unknown as CaretDocument
  // The standard spelling answers first; Blink's legacy one is the fallback for
  // engines that have not shipped it.
  const positionAt = caretDocument.caretPositionFromPoint
  if (positionAt !== undefined) {
    const position = positionAt.call(caretDocument, x, y)
    if (position === null) return null
    return position.offsetNode.nodeType === 3
      ? { text: (position.offsetNode as Text).data, offset: position.offset }
      : null
  }
  const rangeAt = caretDocument.caretRangeFromPoint
  if (rangeAt === undefined) return null
  const range = rangeAt.call(caretDocument, x, y)
  if (range === null) return null
  const node = range.startContainer
  return node.nodeType === 3 ? { text: (node as Text).data, offset: range.startOffset } : null
}

/**
 * Cover a whole view with the file-folder gesture.
 *
 * One delegated handler per view beats a per-row wrapper here: the rows live in
 * virtualized lists whose element identities change as they scroll, and the paths
 * they show are plain text. The hook resolves the path from the pointer, so a row
 * gains the gesture by showing a path — which is what it already does.
 * @param options.reveal - the gesture; absent leaves the native menu untouched.
 * @param options.label - localizes the action, naming the resolved path.
 * @param options.notice - localizes the banner raised once the gesture settles.
 * @returns the handler to spread on the view root, and the menu to render there.
 */
export function useFileLocationMenu({ reveal, label, notice }: {
  reveal: ((path: string) => FileRevealResult) | undefined
  label: (path: string) => string
  notice?: ((path: string) => FileRevealNotice) | undefined
}): { onContextMenu: ((event: MouseEvent) => void) | undefined; menu: ReactNode } {
  const [at, setAt] = useState<{ x: number; y: number; path: string } | null>(null)
  const [banner, setBanner] = useState<{ seq: number; text: string } | null>(null)
  const onContextMenu = useCallback((event: MouseEvent) => {
    // An inner surface that already handled the click owns it: the timeline's
    // drag track suppresses the native menu on purpose, for example.
    if (event.defaultPrevented) return
    const path = pathAtPointer(event)
    if (path === undefined) return
    event.preventDefault()
    setAt({ x: event.clientX, y: event.clientY, path })
  }, [])
  const settle = useCallback((run: () => FileRevealResult, path: string): void => {
    if (notice === undefined) { void run(); return }
    const copy = notice(path)
    void (async () => {
      let text = copy.ok
      try {
        if (await run() === false) text = copy.failed
      } catch { text = copy.failed }
      setBanner(previous => ({ seq: (previous?.seq ?? 0) + 1, text }))
    })()
  }, [notice, reveal])
  // The banner outlives the menu: selecting an item closes the menu, and the
  // banner is the only evidence the reader gets that the gesture happened.
  const menu = (
    <>
      {at === null || reveal === undefined ? null : (
        <Menu
          open
          onClose={() => { setAt(null) }}
          // A long path is ellipsized by the row width, so the full text stays
          // reachable as a tooltip rather than only in the action.
          items={[{ id: 'reveal', label: <span title={at.path}>{label(at.path)}</span> }]}
          onSelect={(id) => {
            const path = at.path
            setAt(null)
            if (id === 'reveal') settle(() => reveal(path), path)
          }}
          portal
          autoFocus
          anchor={null}
          getAnchorRect={() => new DOMRect(at.x, at.y, 0, 0)}
        />
      )}
      {banner === null ? null : (
        <Toast key={banner.seq} text={banner.text} holdMs={1600} onDone={() => { setBanner(null) }} />
      )}
    </>
  )
  return { onContextMenu: reveal === undefined ? undefined : onContextMenu, menu }
}
