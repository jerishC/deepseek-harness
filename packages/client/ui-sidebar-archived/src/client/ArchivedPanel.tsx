/**
 * The archived-conversations panel.
 *
 * A flat list of conversations the user has hidden, searched and restored. It
 * is deliberately not a tree: the archive set is registry-global and carries no
 * grouping, so inventing a hierarchy here would be a second, disagreeing idea of
 * where a conversation belongs. Restoring puts the conversation back where its
 * untouched accounting slot already points.
 *
 * The list is derived, never fetched: the session list projection already holds
 * every session, and the archive set is a display filter over it. That keeps the
 * panel correct the instant a conversation is archived or restored, with no
 * second source to reconcile.
 */
import { useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { UseSessions } from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import { Menu, relativeTime } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from './locales.ts'
import { archivedRowsOf, filterRows, folderOf } from './rows.ts'
import type { ArchivedRow } from './rows.ts'
import css from './ArchivedPanel.module.css'

/** A framework-neutral source a selector hook is synthesized from. */
export interface SnapshotSource<T> {
  readonly getSnapshot: () => T
  readonly subscribe: (listener: () => void) => () => void
}

/**
 * What the panel receives: its locale copy and the framework's global session
 * hooks. Everything else it needs is already closed over by
 * `createArchivedPanel`.
 */
export type ArchivedPanelProps = PropsLocale<'sidebarArchived'> & {
  /** Framework standard hook: the session list projection. */
  readonly useSessions: UseSessions
}

/** The host-side capabilities one archived panel needs. */
export interface ArchivedPanelHost {
  /** Selector hook over the registry-global archive set. */
  readonly useArchived: <T>(select: (ids: readonly SessionId[]) => T) => T
  /** Restore one conversation; rejects with the Host's own words on failure. */
  readonly restore: (sessionId: SessionId) => Promise<void>
  /** Open one conversation without restoring it. */
  readonly open: (sessionId: SessionId) => void
}

/** Localized compact relative time, matching the workspace browser's stamp. */
function timeLabel(row: ArchivedRow, now: number, t: ArchivedPanelProps['t']): string {
  const { unit, n } = relativeTime(row.updatedAt, now)
  return unit === 'now' ? t('time.now') : t(`time.${unit}` as 'time.minutes', { n })
}

/**
 * Build the archived panel over one set of host capabilities.
 *
 * The `main` keyed slot declares no inject face, so the commands and the archive
 * hook are closed over here rather than delivered as props; only the locale copy
 * and the framework's standard session hook arrive through the slot.
 * @param host - the archive hook and the two commands the panel performs.
 * @returns the panel component to register into `main`.
 */
export function createArchivedPanel(host: ArchivedPanelHost) {
  /**
   * Draw the archived-conversations panel.
   * @param props - the locale copy and the standard session hook.
   * @returns the panel body.
   */
  return function ArchivedPanel({ useSessions, t }: ArchivedPanelProps): ReactNode {
    return (
      <ArchivedPanelBody
        useSessions={useSessions}
        useArchived={host.useArchived}
        restore={host.restore}
        open={host.open}
        t={t}
      />
    )
  }
}

/** The panel body, taking every capability as an explicit prop. */
function ArchivedPanelBody({
  useSessions, useArchived, restore, open, t,
}: ArchivedPanelProps & ArchivedPanelHost): ReactNode {
  const [query, setQuery] = useState('')
  // One restore in flight at a time: the archive set is a Host-owned list, so a
  // second concurrent write could only race the echo of the first.
  const [busy, setBusy] = useState<SessionId | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [menu, setMenu] = useState<{ id: SessionId; x: number; y: number } | undefined>(undefined)
  const archived = useArchived(ids => ids)
  const rows = filterRows(archivedRowsOf(useSessions(state => state), archived), query)
  const now = Date.now()

  const restoreRow = (id: SessionId): void => {
    setBusy(id)
    setError(undefined)
    restore(id).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason))
    }).finally(() => { setBusy(undefined) })
  }

  const menuRow = menu === undefined ? undefined : rows.find(row => row.id === menu.id)
  return (
    <div className={css.root} data-archived-panel>
      <div className={css.header}>
        <span className={css.title}>{t('title')}</span>
        {archived.length > 0 && <span className={css.count}>{t('count', { count: String(archived.length) })}</span>}
      </div>
      <div className={css.searchRow}>
        <input
          type="search"
          className={css.search}
          value={query}
          placeholder={t('search.placeholder')}
          aria-label={t('search.aria')}
          data-archived-search
          onChange={(event) => { setQuery(event.target.value) }}
        />
      </div>
      {error !== undefined && (
        <div className={css.error} role="alert" data-archived-error>{t('error.restore', { message: error })}</div>
      )}
      {rows.length === 0
        ? (
          <div className={css.empty} data-archived-empty>
            <span>{query.trim() === '' ? t('empty.none') : t('empty.query', { query: query.trim() })}</span>
            {query.trim() === '' && <span className={css.emptyHint}>{t('empty.noneHint')}</span>}
          </div>
        )
        : (
          <ul className={css.list} role="listbox" aria-label={t('title')}>
            {rows.map(row => (
              <li key={row.id}>
                <div
                  className={clsx(css.row, busy === row.id && css.rowBusy)}
                  role="option"
                  aria-selected={false}
                  tabIndex={0}
                  data-archived-row={row.id}
                  title={row.cwd === undefined ? row.title : row.cwd}
                  onClick={() => { open(row.id) }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      open(row.id)
                    }
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setMenu({ id: row.id, x: event.clientX, y: event.clientY })
                  }}
                >
                  <span className={css.rowTitle}>{row.title}</span>
                  <span className={css.rowMeta}>
                    <span className={css.rowTime}>{timeLabel(row, now, t)}</span>
                    {row.cwd !== undefined && (
                      <span className={css.rowFolder}>{folderOf(row.cwd)}</span>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      <Menu
        open={menu !== undefined && menuRow !== undefined}
        onClose={() => { setMenu(undefined) }}
        items={[{ id: 'restore', label: t('menu.restore') }]}
        onSelect={(id) => {
          const target = menu?.id
          setMenu(undefined)
          if (id === 'restore' && target !== undefined) restoreRow(target)
        }}
        portal
        autoFocus
        getAnchorRect={() => (menu === undefined ? null : {
          left: menu.x,
          top: menu.y,
          right: menu.x,
          bottom: menu.y,
          width: 0,
          height: 0,
          x: menu.x,
          y: menu.y,
          toJSON: () => ({}),
        })}
        anchor={<span className={css.menuAnchor} />}
        className={css.menu}
      />
    </div>
  )
}
