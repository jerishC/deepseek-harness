/**
 * Which changed rows belong to a desktop application rather than to the preview.
 *
 * A Word document, a presentation, an archive: the same names the file tree hands
 * to the operating system, because they are containers the pane cannot render.
 * Unlike the file tree, a row here is never "opened in the sidebar's text
 * viewer" — the window draws its own preview — so a binary row's click goes
 * straight to the desktop and the preview column simply keeps its last file.
 *
 * The list is duplicated from `@deepseek-ai/dsh-client-ui-sidebar-files` on
 * purpose: a plugin bundle may not import another plugin's values, and a shared
 * home in `ui-primitives` would be a client package wider than either caller.
 * The two lists answer one question and should be changed together.
 */
export const NATIVE_OPEN_EXTENSIONS = [
  // Word processing
  'doc', 'docx', 'docm', 'dot', 'dotx', 'dotm', 'rtf',
  // Spreadsheets
  'xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx',
  // Presentations
  'ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'pot', 'potx',
  // OpenDocument and iWork containers
  'odt', 'ods', 'odp', 'ott', 'ots', 'otp', 'pages', 'numbers', 'key',
  // Archives
  'zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz',
] as const

/** {@link NATIVE_OPEN_EXTENSIONS} as a membership test. */
const DESKTOP_OWNED = new Set<string>(NATIVE_OPEN_EXTENSIONS)

/**
 * Whether one name belongs to a desktop application.
 *
 * The test is the last extension only, case-insensitively: `Report.DOCX` is a
 * Word document, and a trailing dot or a leading-dot dotfile is not.
 * @param name - a row's basename, with or without its directories.
 * @returns true when this window has no preview for the name.
 */
export function opensNatively(name: string): boolean {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return false
  return DESKTOP_OWNED.has(name.slice(dot + 1).toLowerCase())
}
