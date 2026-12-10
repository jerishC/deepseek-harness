/**
 * The changes type's chip title: the pen-list sheet before the type's label.
 *
 * Registered under `sidebar.right.pane.tab.title`; without it the chip would show
 * the bare label the registry captured at open time. The body draws its own row
 * glyphs and never this one.
 */
import type { ReactNode } from 'react'
import { IconListPenOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import css from './ChangesBody.module.css'

/**
 * The title as the chip and a floating panel's header show it.
 * @param props - the tab information hook.
 * @returns the pen-list sheet followed by the tab's title text.
 */
export function ChangesTitle({ useTabInfo }: PropsRuntime<'sidebar.right.pane.tab.title'>): ReactNode {
  const { tab } = useTabInfo()
  return (
    <>
      <IconListPenOutline16 className={css.titleIcon} />
      {tab.title}
    </>
  )
}
