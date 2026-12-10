/**
 * The way into the changes window: one button in the conversation header's
 * utilities row, which is the only header seat that admits more than one entry.
 *
 * The corner seat beside it belongs to the right Sidebar's own expand control and
 * is a single occupancy, so this button joins the utilities stack instead. It
 * counts the conversation's changed files without loading any of them: the count
 * is the same fold the window draws, and it renders nothing at all until there is
 * something to see, so a session that changed no files never grows a dead button.
 *
 * The opener arrives through the seat's inject currency; `apply` supplies it, so
 * the component knows only that there is somewhere to open.
 */
import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { IconListPenOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import { changedFilesOf } from './collection.ts'
import type {} from './locales.ts'
import css from './ChangesBody.module.css'

/** What the seat injects: the one command the entry performs. */
export interface ChangesEntryInjected {
  /** Open (or reveal) this session's changes window. */
  readonly open: () => void
}

/** The entry button's props: the header utilities seat, its copy, and its command. */
export type ChangesEntryProps =
  & PropsRuntime<'conversation.session.header.utilities'>
  & PropsLocale<'sidebarChanges'>
  & ChangesEntryInjected

/** The header button; nothing while the conversation has changed no file. */
export function ChangesEntry({ useConversation, open, t }: ChangesEntryProps): ReactNode {
  const count = useConversation(conversation => changedFilesOf(conversation).length)
  if (count === 0) return null
  return (
    <button
      type="button"
      className={css.entry}
      aria-label={t('entry.aria', { count: String(count) })}
      title={t('entry.open')}
      data-changes-entry
      onClick={open}
    >
      <IconListPenOutline16 size={16} />
      <span className={css.entryCount}>{count}</span>
    </button>
  )
}
