/**
 * Stage one of this package's registration: what the `changes` tab type IS.
 *
 * The type is a page, not a viewer: it claims no address. The conversation
 * header's entry opens it, and the guide page offers it, so the window is
 * reachable from both. Rows open through this package's own preview or through
 * the desktop, never by handing the address to another type.
 */
import type { SidebarRightTabDefinition } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-locale/client'
import type {} from './locales.ts'
import { IconListPenOutline16, type IconProps } from '@deepseek-ai/dsh-client-ui-primitives'

/** The tab kind this package owns. */
export const CHANGES_KIND = 'changes'

/** This implementation's identity in the tab system, and the key its body registers under. */
export const CHANGES_ID = '@deepseek-ai/dsh-client-ui-sidebar-changes'

/** The type's glyph at the guide capsule's size: the same pen list a written file reads as. */
function ChangesGlyph({ size, className }: IconProps) {
  return <IconListPenOutline16 size={size} className={className} />
}

/**
 * The changes type's registry definition.
 * @param t - namespace-bound translate, read fresh on every label call.
 * @returns the definition to register.
 */
export function changesDefinition(t: TranslateNS<'sidebarChanges'>): SidebarRightTabDefinition {
  return {
    id: CHANGES_ID,
    kind: CHANGES_KIND,
    priority: 'builtin',
    title: () => t('type.label'),
    guide: [{
      order: 20,
      title: () => t('guide.title'),
      description: () => t('guide.description'),
      icon: ChangesGlyph,
    }],
  }
}
