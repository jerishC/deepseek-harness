/**
 * The archived panel's rail icon.
 *
 * It rides the `sidebar.panellist` list, which owns the button, the selected
 * state, and the label; this component only draws the glyph at the requested
 * edge length.
 */
import type { ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconArchiveOutline20 } from '@deepseek-ai/dsh-client-ui-primitives'

/**
 * Draw the archived-conversations rail glyph.
 * @param props - the requested square edge in pixels from the sidebar shell.
 * @returns the glyph.
 */
export function ArchivedIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  // 20-native glyph in a slot that asks for 16 or 18 rather than drawing a
  // second archive shape in the 16 set.
  return <IconArchiveOutline20 size={size} />
}
