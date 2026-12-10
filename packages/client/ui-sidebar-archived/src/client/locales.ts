/**
 * Everything the archived panel says. Kept in one namespace so the panel owns
 * its whole voice, including the empty and error states.
 */

/** Locale namespace owned by this package. */
export const NS = 'sidebarArchived'

/** Chinese copy. */
export const zh = {
  'panel.label': '已归档',
  'title': '已归档对话',
  'search.placeholder': '搜索归档对话',
  'search.aria': '搜索归档对话',
  'search.clear': '清除搜索',
  'count': '{count} 个归档对话',
  'empty.none': '还没有归档过对话。在对话上右键选择"归档会话"即可移到这里。',
  'empty.noneHint': '归档只是收起来，不会删除对话记录。',
  'empty.query': '没有标题或目录匹配"{query}"的归档对话。',
  'row.menu': '对话操作',
  'menu.restore': '恢复对话',
  'menu.open': '打开对话',
  'row.archivedAt': '归档于 {time}',
  'error.restore': '恢复失败：{message}',
  'error.list': '读取归档列表失败：{message}',
  'status.running': '运行中',
  'time.now': '刚刚',
  'time.minutes': '{n}分钟',
  'time.hours': '{n}小时',
  'time.days': '{n}天',
  'time.months': '{n}个月',
}

/** English copy. */
export const en: Record<keyof typeof zh, string> = {
  'panel.label': 'Archived',
  'title': 'Archived conversations',
  'search.placeholder': 'Search archived conversations',
  'search.aria': 'Search archived conversations',
  'search.clear': 'Clear search',
  'count': '{count} archived',
  'empty.none': 'Nothing archived yet. Right-click a conversation and choose "Archive session" to move it here.',
  'empty.noneHint': 'Archiving only hides a conversation; its transcript is never deleted.',
  'empty.query': 'No archived conversation matches "{query}" by title or folder.',
  'row.menu': 'Conversation actions',
  'menu.restore': 'Restore conversation',
  'menu.open': 'Open conversation',
  'row.archivedAt': 'Archived {time}',
  'error.restore': 'Restore failed: {message}',
  'error.list': 'Could not read archived conversations: {message}',
  'status.running': 'Running',
  'time.now': 'now',
  'time.minutes': '{n}min',
  'time.hours': '{n}h',
  'time.days': '{n}d',
  'time.months': '{n}mo',
}

/** Keys this namespace defines. */
export type SidebarArchivedKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Archived-conversation panel copy. */
    'sidebarArchived': SidebarArchivedKey
  }
}
