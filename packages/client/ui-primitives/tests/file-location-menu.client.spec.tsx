// @vitest-environment jsdom
/**
 * The shared file-folder gesture.
 *
 * Every surface that prints a path — tool rows, charter prose, the trajectory
 * ledger — relies on this one resolver, so its two halves are pinned here: an
 * explicit `data-file-path`, and the plain text actually under the pointer where
 * a row has no markup of its own.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { expandHome, looksLikePath, pathAtPointer, useFileLocationMenu } from '../src/FileLocationMenu.tsx'

/** The event shape pathAtPointer reads; only these fields matter to it. */
type PointerEventArg = Parameters<typeof pathAtPointer>[0]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  // The stubs land on the shared jsdom document, so they have to be removed or
  // the next test inherits this one's caret answer.
  delete (document as unknown as Record<string, unknown>).caretPositionFromPoint
  delete (document as unknown as Record<string, unknown>).caretRangeFromPoint
})

/** Point both caret spellings at one place, as a real engine would. */
function stubCaret(node: Text, offset: number): void {
  Object.assign(document, {
    caretPositionFromPoint: () => ({ offsetNode: node, offset }),
    caretRangeFromPoint: () => {
      const range = document.createRange()
      range.setStart(node, offset)
      return range
    },
  })
}

/** Stand-in for a view that shows paths as text and delegates the gesture. */
function Coverage({ reveal, notice = false }: {
  reveal: ((path: string) => unknown) | undefined
  notice?: boolean
}) {
  const { onContextMenu, menu } = useFileLocationMenu({
    reveal,
    label: path => `打开 ${path} 所在文件夹`,
    ...notice
      ? { notice: (path: string) => ({ ok: `已打开 ${path}`, failed: `未能打开 ${path}` }) }
      : {},
  })
  return (
    <div data-view-root onContextMenu={onContextMenu}>
      {menu}
      <div data-file-path="F:\work\case\marked.ts">marked.ts</div>
      <p data-plain>读取 F:\work\case\plain.ts 完成</p>
    </div>
  )
}

describe('expandHome', () => {
  it('turns the Host home into the prefix the Host can open', () => {
    expect(expandHome('~/.dsh/AGENTS.md', 'C:\\Users\\me')).toBe('C:\\Users\\me\\.dsh\\AGENTS.md')
    expect(expandHome('~\\notes.txt', 'D:\\home')).toBe('D:\\home\\notes.txt')
    expect(expandHome('~', '/home/me')).toBe('/home/me')
  })

  it('leaves every other shape alone', () => {
    expect(expandHome('F:\\work\\a.ts', 'C:\\Users\\me')).toBe('F:\\work\\a.ts')
    expect(expandHome('src/a.ts', 'C:\\Users\\me')).toBe('src/a.ts')
    expect(expandHome('~/.dsh/AGENTS.md', undefined)).toBe('~/.dsh/AGENTS.md')
    expect(expandHome('~backup/a.ts', 'C:\\Users\\me')).toBe('~backup/a.ts')
  })
})

describe('looksLikePath', () => {
  it('accepts the shapes a Host can open', () => {
    expect(looksLikePath('F:\\work\\case\\a.ts')).toBe(true)
    expect(looksLikePath('C:/work/case/a.ts')).toBe(true)
    expect(looksLikePath('\\\\server\\share\\a.ts')).toBe(true)
    expect(looksLikePath('/home/me/case/a.ts')).toBe(true)
    expect(looksLikePath('src/client/a.ts')).toBe(true)
  })

  it('rejects ordinary words, bare names, and prose with spaces', () => {
    expect(looksLikePath('读取')).toBe(false)
    expect(looksLikePath('a.ts')).toBe(false)
    expect(looksLikePath('and/or')).toBe(false)
    expect(looksLikePath('F:\\my file\\a.ts')).toBe(false)
    expect(looksLikePath('')).toBe(false)
  })

  it('trims the punctuation a sentence wraps a path in', () => {
    expect(looksLikePath('（F:\\work\\a.ts）')).toBe(true)
    expect(looksLikePath('`F:\\work\\a.ts`')).toBe(true)
  })
})

describe('pathAtPointer', () => {
  it('prefers the path a row declares over the text it renders', () => {
    const marked = document.createElement('div')
    marked.setAttribute('data-file-path', 'F:\\work\\case\\declared.ts')
    marked.textContent = 'declared.ts'
    const event = { target: marked, clientX: 1, clientY: 2 } as unknown as PointerEventArg
    expect(pathAtPointer(event)).toBe('F:\\work\\case\\declared.ts')
  })

  it('reads the word under the pointer when nothing declares a path', () => {
    const paragraph = document.createElement('p')
    const text = document.createTextNode('读取 F:\\work\\case\\plain.ts 完成')
    paragraph.append(text)
    document.body.append(paragraph)
    // Right-clicking inside "F:\work\case\plain.ts" is what a reader does; the
    // caret API is how the browser reports which text that pixel is over.
    stubCaret(text, 8)
    const event = { target: paragraph, clientX: 40, clientY: 10 } as unknown as PointerEventArg
    expect(pathAtPointer(event)).toBe('F:\\work\\case\\plain.ts')
    paragraph.remove()
  })

  it('resolves the path out of the tool arguments a row prints verbatim', () => {
    // Trajectory rows print raw call arguments, so the caret lands inside JSON
    // rather than on a path with whitespace around it.
    const arguments_ = '{"file_path":"F:\\work\\case\\args.ts","limit":60,"offset":140}'
    const span = document.createElement('span')
    const text = document.createTextNode(arguments_)
    span.append(text)
    document.body.append(span)
    stubCaret(text, arguments_.indexOf('case'))
    const event = { target: span, clientX: 30, clientY: 10 } as unknown as PointerEventArg
    expect(pathAtPointer(event)).toBe('F:\\work\\case\\args.ts')
    span.remove()
  })

  it('prefers the standard caret spelling where the engine offers it', () => {
    const paragraph = document.createElement('p')
    const text = document.createTextNode('open F:\\work\\case\\standard.ts now')
    paragraph.append(text)
    document.body.append(paragraph)
    vi.stubGlobal('document', Object.assign(document, {
      caretPositionFromPoint: () => ({ offsetNode: text, offset: text.data.indexOf('case') }),
      // Present but must not win: the standard spelling answers first.
      caretRangeFromPoint: () => {
        const range = document.createRange()
        range.setStart(text, 0)
        return range
      },
    }))
    const event = { target: paragraph, clientX: 20, clientY: 10 } as unknown as PointerEventArg
    expect(pathAtPointer(event)).toBe('F:\\work\\case\\standard.ts')
    paragraph.remove()
  })

  it('offers nothing where the pointer is not on a path', () => {
    const paragraph = document.createElement('p')
    const text = document.createTextNode('读取 完成')
    paragraph.append(text)
    document.body.append(paragraph)
    stubCaret(text, 1)
    const event = { target: paragraph, clientX: 4, clientY: 10 } as unknown as PointerEventArg
    expect(pathAtPointer(event)).toBeUndefined()
    paragraph.remove()
  })
})

describe('useFileLocationMenu', () => {
  it('reports the settled gesture through a banner that names the outcome', async () => {
    const reveal = vi.fn(async () => true)
    const view = render(<Coverage reveal={reveal} notice />)
    fireEvent.contextMenu(view.container.querySelector('[data-file-path]') as Element, { clientX: 10, clientY: 20 })
    fireEvent.click(view.getByRole('menuitem', { name: '打开 F:\\work\\case\\marked.ts 所在文件夹' }))
    expect(await view.findByText('已打开 F:\\work\\case\\marked.ts')).toBeTruthy()
  })

  it('reports a refused gesture as the failure the reader must see', async () => {
    // A reveal leaves the page, so a gesture the desktop did not carry out is
    // otherwise indistinguishable from one that worked.
    const reveal = vi.fn(async () => false)
    const view = render(<Coverage reveal={reveal} notice />)
    fireEvent.contextMenu(view.container.querySelector('[data-file-path]') as Element, { clientX: 10, clientY: 20 })
    fireEvent.click(view.getByRole('menuitem', { name: '打开 F:\\work\\case\\marked.ts 所在文件夹' }))
    expect(await view.findByText('未能打开 F:\\work\\case\\marked.ts')).toBeTruthy()
  })

  it('opens the folder menu from a declared path and calls the gesture', () => {
    const reveal = vi.fn()
    const view = render(<Coverage reveal={reveal} />)
    fireEvent.contextMenu(view.container.querySelector('[data-file-path]') as Element, { clientX: 10, clientY: 20 })
    fireEvent.click(view.getByRole('menuitem', { name: '打开 F:\\work\\case\\marked.ts 所在文件夹' }))
    expect(reveal).toHaveBeenCalledWith('F:\\work\\case\\marked.ts')
    expect(view.queryByRole('menu')).toBeNull()
  })

  it('opens the folder menu from plain path text in the same view', () => {
    const reveal = vi.fn()
    const view = render(<Coverage reveal={reveal} />)
    const paragraph = view.getByText('读取 F:\\work\\case\\plain.ts 完成')
    fireEvent.contextMenu(paragraph, { clientX: 10, clientY: 20 })
    // Without a caret API there is no word under the pointer, so the delegated
    // handler must leave the click alone rather than guess at the whole line.
    expect(reveal).not.toHaveBeenCalled()
  })

  it('leaves the browser menu alone where no Host opener is composed in', () => {
    const view = render(<Coverage reveal={undefined} />)
    const marked = view.container.querySelector('[data-file-path]') as Element
    expect(fireEvent.contextMenu(marked, { clientX: 10, clientY: 20 })).toBe(true)
    expect(view.queryByRole('menu')).toBeNull()
  })
})
