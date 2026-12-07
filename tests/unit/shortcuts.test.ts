import { describe, expect, it } from 'vitest'
import { DEFAULT_SHORTCUTS, detectShortcutPlatform, findShortcut, formatShortcut, shortcutKeys, shortcutLabel } from '../../src/spec/index.js'

describe('detectShortcutPlatform', () => {
  it('is mac on macOS, iPhone and iPad, other everywhere else', () => {
    expect(detectShortcutPlatform({ platform: 'MacIntel' })).toBe('mac')
    expect(detectShortcutPlatform({ platform: 'iPhone' })).toBe('mac')
    expect(detectShortcutPlatform({ platform: 'iPad' })).toBe('mac')
    expect(detectShortcutPlatform({ platform: 'Win32' })).toBe('other')
    expect(detectShortcutPlatform({ platform: 'Linux x86_64' })).toBe('other')
    expect(detectShortcutPlatform({ platform: 'Linux armv81' })).toBe('other')
  })

  it('falls back to the user agent when the platform is empty, and to other without a navigator', () => {
    expect(detectShortcutPlatform({ platform: '', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })).toBe('mac')
    expect(detectShortcutPlatform({ platform: '', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe('other')
    expect(detectShortcutPlatform(null)).toBe('other')
    expect(detectShortcutPlatform({})).toBe('other')
  })
})

describe('formatShortcut', () => {
  it('writes Mod as the command key on a Mac and as Ctrl elsewhere', () => {
    expect(formatShortcut('Mod-b', 'mac')).toBe('⌘B')
    expect(formatShortcut('Mod-b', 'other')).toBe('Ctrl+B')
  })

  it('puts the symbols in the order a Mac shows them (option, shift, command)', () => {
    expect(formatShortcut('Mod-Shift-z', 'mac')).toBe('⇧⌘Z')
    expect(formatShortcut('Mod-Alt-1', 'mac')).toBe('⌥⌘1')
    expect(formatShortcut('Mod-Alt-Shift-1', 'mac')).toBe('⌥⇧⌘1')
  })

  it('writes Ctrl+Alt+Shift in that order elsewhere and keeps key names', () => {
    expect(formatShortcut('Mod-Shift-z', 'other')).toBe('Ctrl+Shift+Z')
    expect(formatShortcut('Mod-Alt-1', 'other')).toBe('Ctrl+Alt+1')
    expect(formatShortcut('Mod-Alt-Shift-1', 'other')).toBe('Ctrl+Alt+Shift+1')
    expect(formatShortcut('Tab', 'other')).toBe('Tab')
    expect(formatShortcut('Shift-Tab', 'mac')).toBe('⇧Tab')
    expect(formatShortcut('Shift-Enter', 'other')).toBe('Shift+Enter')
  })
})

describe('DEFAULT_SHORTCUTS', () => {
  it('has unique ids and unique key combinations on each system', () => {
    const ids = DEFAULT_SHORTCUTS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const platform of ['mac', 'other'] as const) {
      const keys = DEFAULT_SHORTCUTS.map((s) => shortcutKeys(s, platform))
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('knows every toolbar button that has a shortcut', () => {
    for (const id of ['bold', 'italic', 'underline', 'strike', 'code', 'alignLeft', 'alignCenter', 'alignRight', 'alignDistribute', 'bulletList', 'orderedList', 'blockquote', 'undo', 'redo']) {
      expect(findShortcut(id), id).toBeDefined()
    }
  })

  it('shows each system its usual redo key', () => {
    expect(shortcutLabel('redo', 'mac')).toBe('⇧⌘Z')
    expect(shortcutLabel('redo', 'other')).toBe('Ctrl+Y')
    expect(shortcutLabel('undo', 'mac')).toBe('⌘Z')
    expect(shortcutLabel('undo', 'other')).toBe('Ctrl+Z')
  })

  it('gives an empty text for an id it does not know', () => {
    expect(shortcutLabel('nope', 'mac')).toBe('')
  })
})
