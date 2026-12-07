/**
 * The keyboard shortcuts the editor binds, in one list, and the code that writes them for the reader's system.
 * Pure functions, no DOM: the toolbar tooltips, the demo and the tests all read this one list.
 *
 * Keys are written like Tiptap / ProseMirror write them: `Mod-b`, `Mod-Shift-z`, `Mod-Alt-1`, `Tab`. `Mod` is the command key
 * (Cmd) on a Mac and Ctrl everywhere else, so one list is right on every system.
 */

export type ShortcutPlatform = 'mac' | 'other'

/** What the shortcut code needs from `navigator` (anything else is ignored). */
export interface ShortcutNavigator {
  platform?: string
  userAgent?: string
}

/**
 * `'mac'` on macOS, iPhone and iPad, `'other'` (Windows, Linux, Android ...) otherwise. It reads `navigator.platform` the same way
 * ProseMirror does when it decides what `Mod` means, so the label and the key that really works always agree.
 */
export function detectShortcutPlatform(nav?: ShortcutNavigator | null): ShortcutPlatform {
  const source = nav === undefined ? (typeof navigator !== 'undefined' ? navigator : null) : nav
  if (!source) return 'other'
  return /Mac|iP(hone|[oa]d)/.test(source.platform || source.userAgent || '') ? 'mac' : 'other'
}

const MAC_SYMBOL: Record<string, string> = { ctrl: '⌃', alt: '⌥', shift: '⇧', mod: '⌘' }
const MAC_ORDER = ['ctrl', 'alt', 'shift', 'mod']
const OTHER_NAME: Record<string, string> = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', mod: 'Ctrl' }
const OTHER_ORDER = ['ctrl', 'mod', 'alt', 'shift']

/**
 * Writes a key combination for people. `formatShortcut('Mod-Shift-z', 'mac')` is `⇧⌘Z`, `formatShortcut('Mod-Shift-z', 'other')` is
 * `Ctrl+Shift+Z`. A name with more than one letter (`Tab`, `Enter`) is kept as it is.
 */
export function formatShortcut(keys: string, platform: ShortcutPlatform = detectShortcutPlatform()): string {
  const parts = keys.split('-').filter((part) => part !== '')
  const key = parts.pop() ?? ''
  const mods = new Set(parts.map((part) => part.toLowerCase()))
  const shown = key.length === 1 ? key.toUpperCase() : key
  if (platform === 'mac') {
    return MAC_ORDER.filter((m) => mods.has(m)).map((m) => MAC_SYMBOL[m]).join('') + shown
  }
  return [...OTHER_ORDER.filter((m) => mods.has(m)).map((m) => OTHER_NAME[m]), shown].join('+')
}

export type ShortcutGroup = 'text' | 'paragraph' | 'list' | 'history' | 'other'

export interface ShortcutDefinition {
  /** The toolbar item this shortcut belongs to (`bold`, `alignLeft` ...) or a short name. */
  id: string
  /** English name, e.g. for a help table. */
  label: string
  group: ShortcutGroup
  /** The combination on Windows / Linux, in the notation above. */
  keys: string
  /** The combination on a Mac when it is not the same as `keys`. */
  macKeys?: string
  /** `tiptap`: bound by a Tiptap extension the library includes. `ddt`: bound by this library. */
  source: 'tiptap' | 'ddt'
}

/**
 * Every shortcut the editor binds itself. The browser's own editing keys (copy, paste, select all, arrows, Home / End) work too
 * but are the browser's, not ours, so they are not listed. A host can add its own through the `extensions` option.
 * Browsers keep a few combinations for themselves (for example Ctrl+Shift+J opens the developer tools in Chrome on Windows), and a page
 * cannot take those; the tests cannot see that, because they press keys inside the page.
 */
export const DEFAULT_SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: 'bold', label: 'Bold', group: 'text', keys: 'Mod-b', source: 'tiptap' },
  { id: 'italic', label: 'Italic', group: 'text', keys: 'Mod-i', source: 'tiptap' },
  { id: 'underline', label: 'Underline', group: 'text', keys: 'Mod-u', source: 'tiptap' },
  { id: 'strike', label: 'Strikethrough', group: 'text', keys: 'Mod-Shift-s', source: 'tiptap' },
  { id: 'code', label: 'Inline code', group: 'text', keys: 'Mod-e', source: 'tiptap' },
  { id: 'alignLeft', label: 'Align left', group: 'paragraph', keys: 'Mod-Shift-l', source: 'ddt' },
  { id: 'alignCenter', label: 'Center', group: 'paragraph', keys: 'Mod-Shift-e', source: 'ddt' },
  { id: 'alignRight', label: 'Align right', group: 'paragraph', keys: 'Mod-Shift-r', source: 'ddt' },
  { id: 'alignDistribute', label: 'Justify', group: 'paragraph', keys: 'Mod-Shift-j', source: 'ddt' },
  { id: 'heading1', label: 'Heading 1', group: 'paragraph', keys: 'Mod-Alt-1', source: 'tiptap' },
  { id: 'heading2', label: 'Heading 2', group: 'paragraph', keys: 'Mod-Alt-2', source: 'tiptap' },
  { id: 'heading3', label: 'Heading 3', group: 'paragraph', keys: 'Mod-Alt-3', source: 'tiptap' },
  { id: 'heading4', label: 'Heading 4', group: 'paragraph', keys: 'Mod-Alt-4', source: 'tiptap' },
  { id: 'heading5', label: 'Heading 5', group: 'paragraph', keys: 'Mod-Alt-5', source: 'tiptap' },
  { id: 'heading6', label: 'Heading 6', group: 'paragraph', keys: 'Mod-Alt-6', source: 'tiptap' },
  { id: 'bulletList', label: 'Bullet list', group: 'list', keys: 'Mod-Shift-8', source: 'tiptap' },
  { id: 'orderedList', label: 'Numbered list', group: 'list', keys: 'Mod-Shift-7', source: 'tiptap' },
  { id: 'blockquote', label: 'Block quote', group: 'list', keys: 'Mod-Shift-b', source: 'tiptap' },
  { id: 'undo', label: 'Undo', group: 'history', keys: 'Mod-z', source: 'tiptap' },
  // Ctrl+Y and Cmd+Shift+Z both work on every system; each system's usual one is shown.
  { id: 'redo', label: 'Redo', group: 'history', keys: 'Mod-y', macKeys: 'Mod-Shift-z', source: 'tiptap' },
  { id: 'tab', label: 'Insert a tab (inside a list: move the item in)', group: 'other', keys: 'Tab', source: 'ddt' },
  { id: 'untab', label: 'Remove the tab before the caret (inside a list: move the item out)', group: 'other', keys: 'Shift-Tab', source: 'ddt' },
  { id: 'lineBreak', label: 'Line break inside a paragraph', group: 'other', keys: 'Shift-Enter', source: 'tiptap' },
]

/** The shortcut definition with this id, or undefined. */
export function findShortcut(id: string): ShortcutDefinition | undefined {
  return DEFAULT_SHORTCUTS.find((shortcut) => shortcut.id === id)
}

/** The key combination of a shortcut for this system, in the notation above (`Mod-Shift-z`). */
export function shortcutKeys(shortcut: ShortcutDefinition, platform: ShortcutPlatform = detectShortcutPlatform()): string {
  return platform === 'mac' && shortcut.macKeys ? shortcut.macKeys : shortcut.keys
}

/** The shortcut with this id written for people (`⌘B` / `Ctrl+B`), or '' when there is none. */
export function shortcutLabel(id: string, platform: ShortcutPlatform = detectShortcutPlatform()): string {
  const shortcut = findShortcut(id)
  return shortcut ? formatShortcut(shortcutKeys(shortcut, platform), platform) : ''
}
