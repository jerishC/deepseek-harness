/**
 * `sidebarChanges` namespace dictionaries, and the namespace's declaration.
 *
 * The copy names the window, its two empty states, the preview's own states, and
 * the same two desktop gestures the file tree offers, because a row here can be
 * handed to the same desktop application and one failure line has to read the
 * same in both panes.
 *
 * The namespace merge lives with its key set so that any module naming
 * `TranslateNS<'sidebarChanges'>` or `PropsLocale<'sidebarChanges'>` needs only
 * this file, whichever entry a program loads first.
 */
import type {} from '@deepseek-ai/dsh-client-ui-slots'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Changes tab type name, guide entry, row states, preview, and failure lines. */
    sidebarChanges: SidebarChangesKey
  }
}

/** Simplified Chinese dictionary and key-set source of truth. */
export const zh = {
  'type.label': '变更',
  'guide.title': '本次对话的变更',
  'guide.description': '查看这轮对话生成或修改过的全部文件',
  'entry.button': '本次对话的变更',
  'entry.open': '查看本次对话改动过的文件',
  'entry.aria': '本次对话的变更，{count} 个文件',
  'entry.ariaEmpty': '本次对话的变更，暂无文件',
  'header.count': '{count} 个文件',
  'header.reveal': '在文件夹中显示工作区',
  'empty.conversation': '这次对话还没有生成或修改过文件。',
  'empty.presentedOnly': '这些文件是经 present 声明的，本次会话没有记录到写入操作。',
  noWorkspace: '这个会话没有工作区目录，无法预览文件内容。',
  'row.turnFirst': '第 {turn} 轮写入',
  'row.turnLatest': '最近一次改动：第 {turn} 轮',
  'row.presented': '已声明交付',
  'preview.placeholder': '选择一个文件查看内容',
  'preview.loading': '正在读取…',
  'preview.empty': '这个文件是空的。',
  'preview.binary': '这个文件不是文本，无法在这里预览。',
  'preview.truncated': '文件较大，只显示前 {lines} 行。',
  'preview.missing': '这个文件不在了。可能已被移动或删除。',
  'preview.directory': '这是一个目录，不是文件。',
  'native.open': '用默认应用打开',
  'native.reveal': '在文件夹中显示',
  'native.failed': '打开失败：{message}',
  'error.notFound': '这个文件不在了。可能已被移动或删除。',
  'error.outsideWorkspace': '这个文件在工作区之外，侧栏不会读取它。',
  'error.notFile': '这不是一个文件，没法读取内容。',
  'error.tooLarge': '文件超过 32 MiB，无法在这里预览。',
  'error.unavailable': '读取失败：{message}',
} satisfies Record<string, string>

/** Changes dictionary key union. */
export type SidebarChangesKey = keyof typeof zh

/** English dictionary, checked against the Chinese key set. */
export const en = {
  'type.label': 'Changes',
  'guide.title': 'Changes in this conversation',
  'guide.description': 'Every file this conversation created or modified',
  'entry.button': 'Changes in this conversation',
  'entry.open': 'See the files this conversation changed',
  'entry.aria': 'Changes in this conversation, {count} files',
  'entry.ariaEmpty': 'Changes in this conversation, no files yet',
  'header.count': '{count} files',
  'header.reveal': 'Show the workspace in the file manager',
  'empty.conversation': 'This conversation has not created or modified any file yet.',
  'empty.presentedOnly': 'These files were declared through present; this session recorded no write operations.',
  noWorkspace: 'This session has no workspace directory, so file contents cannot be previewed.',
  'row.turnFirst': 'Written in turn {turn}',
  'row.turnLatest': 'Last changed in turn {turn}',
  'row.presented': 'Declared for delivery',
  'preview.placeholder': 'Pick a file to see its contents',
  'preview.loading': 'Reading…',
  'preview.empty': 'This file is empty.',
  'preview.binary': 'This file is not text, so it cannot be previewed here.',
  'preview.truncated': 'Large file: showing the first {lines} lines.',
  'preview.missing': 'This file is gone. It may have been moved or deleted.',
  'preview.directory': 'This is a directory, not a file.',
  'native.open': 'Open in the default application',
  'native.reveal': 'Show in the file manager',
  'native.failed': 'Open failed: {message}',
  'error.notFound': 'This file is gone. It may have been moved or deleted.',
  'error.outsideWorkspace': 'This file is outside the workspace, so the sidebar will not read it.',
  'error.notFile': 'That is not a file, so there is nothing to read.',
  'error.tooLarge': 'The file is over 32 MiB, too large to preview here.',
  'error.unavailable': 'Read failed: {message}',
} satisfies Record<SidebarChangesKey, string>
