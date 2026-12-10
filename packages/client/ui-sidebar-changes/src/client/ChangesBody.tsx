/**
 * The changes window's body: every file this conversation created or modified,
 * and one row's contents beside the list.
 *
 * The list is not state — it is folded from the Conversation on every render, so
 * it follows the transcript the moment a Turn publishes another mutation. What
 * the body owns is the reader's progress: which row is selected, and the preview
 * the face loaded for it.
 *
 * A row shows the basename in full ink and the directories muted, because the
 * first question about a changed file is which of the two same-named ones it is.
 * The turn it first appeared in rides the row's title, and a declared delivery
 * adds a marker: a file the model chose to present is worth spotting among the
 * edits it made on the way.
 */
import { useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import clsx from 'clsx'
import type { RemoteFailure } from '@deepseek-ai/dsh-api-remotes/client'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import {
  FileTypeIcon, IconFolderOpenOutline16, IconListPenOutline16, IconRightUpOutline16,
  classifyFileType,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { absolutePathOf, changedFilesOf, type ChangedFile } from './collection.ts'
import type { ChangesInjected } from './face.ts'
import { opensNatively } from './native-open.ts'
import type {} from './locales.ts'
import type { PreviewState, createChangesStore } from './store.ts'
import css from './ChangesBody.module.css'

/** The body's composed props: the tab it draws, its store, its face, and its copy. */
export type ChangesBodyProps =
  & PropsRuntime<'sidebar.right.pane.tab'>
  & PropsStore<ReturnType<typeof createChangesStore>>
  & InjectFace<ChangesInjected>
  & PropsLocale<'sidebarChanges'>

/** Split one path into the directory prefix the row mutes and the name it emphasises. */
function splitPath(path: string): { readonly directory: string; readonly name: string } {
  const at = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  if (at < 0) return { directory: '', name: path }
  return { directory: path.slice(0, at + 1), name: path.slice(at + 1) }
}

/**
 * Say why a file could not be read, in terms of the file.
 * @param t - namespace-bound translate.
 * @param failure - the settled Remote failure.
 * @returns the line to show in the preview.
 */
export function failureLine(t: TranslateNS<'sidebarChanges'>, failure: RemoteFailure): string {
  switch (failure.code) {
    case 'workspace-file/not-found': return t('error.notFound')
    case 'workspace-file/outside-workspace': return t('error.outsideWorkspace')
    case 'workspace-file/not-regular-file': return t('error.notFile')
    case 'workspace-file/too-large': return t('error.tooLarge')
    // Carrier and unclassified host failures reach the reader as themselves:
    // this window knows nothing useful to add to a transport-level message.
    default: return t('error.unavailable', { message: failure.message })
  }
}

/** The source lines of one preview, numbered, with the first column kept as its own span. */
function LineNumbers({ text }: { text: string }): ReactNode {
  const lines = text.split('\n')
  return (
    <pre className={css.code}>
      {/* The index is the line's identity: a preview is replaced wholesale,
          never reordered or spliced. */}
      {lines.map((line, index) => (
        <span key={index} className={css.codeLine} data-changes-line>
          <span className={css.lineNo}>{index + 1}</span>
          <span className={css.lineText}>{line}</span>
        </span>
      ))}
    </pre>
  )
}

/** One row: the file's type sheet, its muted directories, its name, and the delivery marker. */
function Row({
  file, root, selected, onSelect,
}: { file: ChangedFile; root: string; selected: boolean; onSelect: () => void }): ReactNode {
  const absolute = absolutePathOf(root, file.path)
  const { directory, name } = splitPath(file.path)
  const title = file.path
  return (
    <li className={css.item}>
      <button
        type="button"
        className={clsx(css.row, selected && css.rowSelected)}
        aria-current={selected || undefined}
        title={title}
        data-changes-path={absolute}
        data-changes-selected={selected || undefined}
        onClick={onSelect}
      >
        <FileTypeIcon kind={classifyFileType(name)} size={16} className={css.fileIcon} />
        <span className={css.name}>
          {directory !== '' && <span className={css.directory}>{directory}</span>}
          <span className={css.basename}>{name}</span>
        </span>
        {file.presented !== undefined && <span className={css.delivered} data-changes-delivered />}
      </button>
    </li>
  )
}

/** The preview half: one file's contents, or what stands in for them. */
function Preview({
  path, state, native, t,
}: {
  path: string | undefined
  state: PreviewState | undefined
  native: { readonly available: boolean; readonly open: (path: string) => void; readonly reveal: (path: string) => void }
  t: TranslateNS<'sidebarChanges'>
}): ReactNode {
  if (path === undefined) {
    return <p className={css.placeholder} data-changes-preview="none">{t('preview.placeholder')}</p>
  }
  const header = (
    <div className={css.previewHeader}>
      <span className={css.previewPath} title={path}>{splitPath(path).name}</span>
      {native.available && (
        <span className={css.previewTools}>
          <button
            type="button"
            className={css.tool}
            aria-label={t('native.open')}
            title={t('native.open')}
            data-changes-native-open
            onClick={() => { native.open(path) }}
          >
            <IconRightUpOutline16 size={14} />
          </button>
          <button
            type="button"
            className={css.tool}
            aria-label={t('native.reveal')}
            title={t('native.reveal')}
            data-changes-native-reveal
            onClick={() => { native.reveal(path) }}
          >
            <IconFolderOpenOutline16 size={14} />
          </button>
        </span>
      )}
    </div>
  )
  if (state === undefined || state.kind === 'loading') {
    return <>{header}<p className={css.note} data-changes-preview="loading">{t('preview.loading')}</p></>
  }
  if (state.kind === 'binary') {
    return <>{header}<p className={css.note} data-changes-preview="binary">{t('preview.binary')}</p></>
  }
  if (state.kind === 'tooLarge') {
    return <>{header}<p className={css.note} data-changes-preview="too-large">{t('error.tooLarge')}</p></>
  }
  if (state.kind === 'directory') {
    return <>{header}<p className={css.note} data-changes-preview="directory">{t('preview.directory')}</p></>
  }
  if (state.kind === 'missing') {
    return <>{header}<p className={css.note} data-changes-preview="missing">{t('preview.missing')}</p></>
  }
  if (state.kind === 'failed') {
    return (
      <>
        {header}
        <p className={css.note} data-changes-preview="failed">{failureLine(t, state.failure)}</p>
      </>
    )
  }
  if (state.text === '') {
    return <>{header}<p className={css.note} data-changes-preview="empty">{t('preview.empty')}</p></>
  }
  return (
    <>
      {header}
      <div className={css.previewBody} data-changes-preview="ready">
        <LineNumbers text={state.text} />
        {state.truncated && (
          <p className={css.note}>{t('preview.truncated', { lines: String(state.text.split('\n').length) })}</p>
        )}
      </div>
    </>
  )
}

/** The changes window: the conversation's changed files, and the selected one's contents. */
export function ChangesBody({
  sessionId, useTabInfo, useSessions, useConversation, useStore, actions,
  select, openNative, revealNative, useDesktop, t,
}: ChangesBodyProps): ReactNode {
  const { tab } = useTabInfo()
  const { signal } = tab
  const cwd = useSessions(sessions => sessions.byId[sessionId]?.cwd)
  const files = useConversation(conversation => changedFilesOf(conversation))
  const state = useStore(store => store.byTab[tab.id])
  const desktop = useDesktop(value => value === true)

  useEffect(() => {
    // A bucket gone because the record aborted must not be re-seeded by a
    // component that has not unmounted yet.
    if (state !== undefined || signal.aborted) return
    actions.start(tab.id)
  }, [state, tab.id, signal, actions])

  // The row list is folded per render; the native gestures are the only
  // handlers that need identity stability, and they are cheap to rebuild.
  const root = cwd
  const rows = useMemo(() => root === undefined ? [] : files, [root, files])
  if (root === undefined) {
    return (
      <div className={css.status} data-changes-state="no-workspace">
        <p className={css.statusLine}>{t('noWorkspace')}</p>
      </div>
    )
  }
  if (state === undefined) return null
  if (rows.length === 0) {
    return (
      <div className={css.status} data-changes-state="empty">
        <IconListPenOutline16 size={20} className={css.emptyIcon} />
        <p className={css.statusLine}>{t('empty.conversation')}</p>
      </div>
    )
  }
  // The face performs the read the row starts; the selection itself is recorded
  // here as well, so the pane answers the click even when the preview is the
  // same file the reader already had (the store keeps one selection per tab).
  const choose = (absolute: string): void => {
    actions.selected(tab.id, absolute)
    select(tab.id, absolute, signal)
  }
  const selected = state.selected
  const native = {
    available: desktop,
    open: (path: string) => { openNative(path, signal) },
    reveal: (path: string) => { revealNative(path, signal) },
  }
  return (
    <div className={css.root} data-changes-state="list">
      <div className={css.header}>
        <span className={css.count}>{t('header.count', { count: String(rows.length) })}</span>
      </div>
      <div className={css.body}>
        <ul className={css.level}>
          {rows.map((file) => {
            const absolute = absolutePathOf(root, file.path)
            return (
              <Row
                key={file.path}
                file={file}
                root={root}
                selected={absolute === selected}
                onSelect={() => {
                  // A name the sidebar cannot render (a container format) has no
                  // useful text preview, so the row goes to the desktop instead.
                  if (opensNatively(file.path)) native.open(absolute)
                  else choose(absolute)
                }}
              />
            )
          })}
        </ul>
        <div className={css.preview}>
          <Preview
            path={selected}
            state={selected === undefined ? undefined : state.previews[selected]}
            native={native}
            t={t}
          />
        </div>
      </div>
    </div>
  )
}
