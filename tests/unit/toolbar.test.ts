// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { createToolbar as createToolbarRaw, DEFAULT_FONTS, type Toolbar, type ToolbarOptions } from '../../src/toolbar/index.js'
import { registerToolbar, DocsDesignerTemplateElement } from '../../src/element/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

let host: HTMLElement
let page: HTMLElement
let editor: DocumentEditor
let toolbar: Toolbar | undefined

/** The editor has been focused once (the formatting controls only wake up after that or a selection). */
const touch = (): void => {
  editor.tiptap.emit('focus', { editor: editor.tiptap, event: new FocusEvent('focus'), transaction: editor.tiptap.state.tr })
}
const createToolbar = (options: ToolbarOptions): Toolbar => {
  const created = createToolbarRaw(options)
  touch()
  created.update()
  return created
}

const paragraphDoc = {
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }] },
} as const

beforeEach(() => {
  host = document.createElement('div')
  page = document.createElement('div')
  document.body.append(host, page)
  editor = createDocumentEditor({ element: page, value: paragraphDoc as never })
})
afterEach(() => {
  toolbar?.destroy()
  toolbar = undefined
  editor.destroy()
  host.remove()
  page.remove()
})

const button = (label: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const click = (el: Element): void => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}
const selectAll = (): void => {
  editor.tiptap.commands.selectAll()
}
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
const openMenu = (label: string): HTMLElement => {
  click(button(label))
  return host.querySelector<HTMLElement>(`.ddt-tb-panel:not([hidden])`)!
}
const menuItem = (panel: HTMLElement, text: string): HTMLButtonElement =>
  [...panel.querySelectorAll<HTMLButtonElement>('.ddt-tb-item')].find((b) => b.textContent?.trim() === text)!

describe('createToolbar: structure', () => {
  it('renders a labelled toolbar with the default controls', () => {
    toolbar = createToolbar({ element: host, editor })
    const root = host.querySelector('.ddt-toolbar')!
    expect(root.getAttribute('role')).toBe('toolbar')
    for (const label of ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Align left', 'Center', 'Align right', 'Undo', 'Redo', 'Line spacing', 'Page margins', 'Font size', 'Font']) {
      expect(button(label), label).not.toBeNull()
    }
    expect(host.querySelectorAll('.ddt-toolbar svg.ddt-icon').length).toBeGreaterThan(10)
    // Own icons: no external image or font is requested.
    expect(host.innerHTML).not.toMatch(/<img|<link|src=|href=/)
  })

  it('shows only the requested items', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'separator', 'undo'] })
    expect(host.querySelectorAll('button.ddt-tb-btn').length).toBe(2)
    expect(host.querySelectorAll('.ddt-tb-sep').length).toBe(1)
  })

  it('translates labels', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold'], labels: { bold: 'Gras' } })
    expect(button('Gras')).not.toBeNull()
  })

  it('injects its styles once and removes them with the last toolbar', () => {
    const other = document.createElement('div')
    document.body.append(other)
    const second = createToolbar({ element: other, editor })
    toolbar = createToolbar({ element: host, editor })
    expect(document.head.querySelectorAll('style[data-ddt-toolbar]').length).toBe(1)
    second.destroy()
    expect(document.head.querySelector('style[data-ddt-toolbar]')).not.toBeNull()
    toolbar.destroy()
    toolbar.destroy() // idempotent
    expect(document.head.querySelector('style[data-ddt-toolbar]')).toBeNull()
    expect(host.querySelector('.ddt-toolbar')).toBeNull()
    other.remove()
  })

  it('does not load web fonts unless asked', () => {
    toolbar = createToolbar({ element: host, editor })
    expect(document.head.querySelector('link[data-ddt-fonts]')).toBeNull()
    toolbar.destroy()
    toolbar = createToolbar({ element: host, editor, webFonts: true })
    const link = document.head.querySelector<HTMLLinkElement>('link[data-ddt-fonts]')!
    expect(link.href).toContain('fonts.googleapis.com/css2?')
    expect(link.href).toContain('family=Open+Sans:wght@400;700')
    link.remove()
  })
})

describe('createToolbar: extending it', () => {
  it('shows your own fonts in your own group, and a font list you replaced', async () => {
    toolbar = createToolbar({
      element: host,
      editor,
      items: ['fontFamily'],
      fonts: [
        { label: 'Brand Sans', family: '"Brand Sans", sans-serif', source: 'custom', group: 'Brand' },
        { label: 'Plain', family: 'Plain, serif', source: 'custom' },
        ...DEFAULT_FONTS.filter((f) => f.label === 'Prompt'),
      ],
      fontGroupLabels: { Brand: 'Our fonts' },
    })
    const panel = openMenu('Font')
    const headings = [...panel.querySelectorAll('.ddt-tb-heading')].map((h) => h.textContent)
    expect(headings).toEqual(['Thai fonts', 'Our fonts'])
    const labels = [...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent?.trim())
    // Fonts without a group come first (no heading), then the Thai group, then your own group.
    expect(labels).toEqual(['Default', 'Plain', 'Prompt', 'Brand Sans'])
    expect(labels).not.toContain('Arial')
    selectAll()
    click(menuItem(panel, 'Brand Sans'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontFamily).toBe('"Brand Sans", sans-serif')
  })

  it('orders font groups as asked', () => {
    toolbar = createToolbar({
      element: host,
      editor,
      items: ['fontFamily'],
      fonts: [
        { label: 'A', family: 'A, serif', source: 'custom', group: 'one' },
        { label: 'B', family: 'B, serif', source: 'custom', group: 'two' },
      ],
      fontGroupOrder: ['two', 'one'],
    })
    const panel = openMenu('Font')
    expect([...panel.querySelectorAll('.ddt-tb-heading')].map((h) => h.textContent)).toEqual(['two', 'one'])
  })

  it('adds buttons of your own between the built-in ones, with a pressed state and a disabled state in view mode', async () => {
    const onClick = vi.fn()
    toolbar = createToolbar({
      element: host,
      editor,
      items: [
        'bold',
        'separator',
        { id: 'hello', label: 'Say hello', icon: '<svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>', onClick, isActive: (e) => e.getValue().layout.lineHeight === 1.3 },
        { id: 'always', label: 'Always on', icon: 'AO', onClick: () => undefined, enabledInViewMode: true },
      ],
    })
    const hello = button('Say hello')
    expect(hello.getAttribute('data-ddt-item')).toBe('hello')
    expect(hello.querySelector('svg.ddt-icon')).not.toBeNull()
    expect(hello.getAttribute('aria-pressed')).toBe('true')
    click(hello)
    expect(onClick).toHaveBeenCalledWith(editor)
    editor.setEditable(false)
    toolbar.update()
    expect(hello.disabled).toBe(true)
    expect(button('Always on').disabled).toBe(false)
    expect(button('Always on').textContent).toContain('AO')
    await tick()
  })

  it('replaces built-in icons with your own markup and keeps the others', () => {
    toolbar = createToolbar({
      element: host,
      editor,
      items: ['bold', 'italic', 'fontSize'],
      icons: { bold: '<svg viewBox="0 0 24 24" data-mine="bold"><path d="M0 0h24v24H0z"/></svg>', chevronDown: '<svg viewBox="0 0 24 24" data-mine="chev"><path d="M0 0z"/></svg>' },
    })
    expect(button('Bold').querySelector('[data-mine="bold"]')).not.toBeNull()
    expect(button('Italic').querySelector('[data-mine]')).toBeNull()
    expect(button('Font size').querySelector('[data-mine="chev"]')).not.toBeNull()
  })

  it('writes the font size at the caret as a number, without a size icon', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
    const size = button('Font size').querySelector('.ddt-tb-size')!
    // The pt number is the whole button (plus the drop-down arrow): there is no "Aa" picture.
    expect(button('Font size').querySelectorAll('svg.ddt-icon').length).toBe(1)
    // Text without a size shows the default size.
    expect(size.textContent).toBe('16')
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(size.textContent).toBe('24')
  })
})

describe('createToolbar: clear formatting', () => {
  it('removes bold, italic, font and size from the selection and is disabled in view mode', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'italic', 'fontSize', 'clearFormat'] })
    selectAll()
    click(button('Bold'))
    click(button('Italic'))
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(JSON.stringify(editor.getValue())).toMatch(/"type":"bold"/)
    expect(JSON.stringify(editor.getValue())).toMatch(/"fontSize":24/)
    click(button('Clear formatting'))
    await tick()
    const after = JSON.stringify(editor.getValue())
    expect(after).not.toMatch(/"type":"(bold|italic|textStyle)"/)
    expect(after).toContain('Hello world')
    editor.setEditable(false)
    toolbar.update()
    expect(button('Clear formatting').disabled).toBe(true)
  })

  it('is part of the default toolbar, right after strikethrough', () => {
    toolbar = createToolbar({ element: host, editor })
    const labels = [...host.querySelectorAll('button.ddt-tb-btn')].map((b) => b.getAttribute('aria-label'))
    expect(labels.indexOf('Clear formatting')).toBe(labels.indexOf('Strikethrough') + 1)
  })
})

describe('createToolbar: text style', () => {
  it('toggles bold, italic, underline and strike on the selection and shows the pressed state', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    for (const [label, mark] of [['Bold', 'bold'], ['Italic', 'italic'], ['Underline', 'underline'], ['Strikethrough', 'strike']] as const) {
      click(button(label))
      await tick()
      expect(editor.tiptap.isActive(mark), mark).toBe(true)
      expect(button(label).getAttribute('aria-pressed'), label).toBe('true')
      click(button(label))
      await tick()
      expect(editor.tiptap.isActive(mark), mark).toBe(false)
      expect(button(label).getAttribute('aria-pressed'), label).toBe('false')
    }
  })

  it('aligns left, center, right and Thai distribution', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    for (const [label, align] of [['Center', 'center'], ['Align right', 'right'], ['Distribute (Thai justify)', 'justify'], ['Align left', null]] as const) {
      click(button(label))
      await tick()
      const first = editor.getValue().content.content?.[0]
      expect(first?.attrs?.textAlign ?? null, label).toBe(align)
      expect(button(label).getAttribute('aria-pressed'), label).toBe('true')
    }
  })

  it('undo and redo follow the history', async () => {
    toolbar = createToolbar({ element: host, editor })
    expect(button('Undo').disabled).toBe(true)
    selectAll()
    click(button('Bold'))
    await tick()
    expect(button('Undo').disabled).toBe(false)
    click(button('Undo'))
    await tick()
    expect(editor.tiptap.isActive('bold')).toBe(false)
    expect(button('Redo').disabled).toBe(false)
    click(button('Redo'))
    await tick()
    expect(editor.tiptap.isActive('bold')).toBe(true)
  })
})

describe('createToolbar: menus', () => {
  it('sets the font family from the font menu and shows it on the button', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    const panel = openMenu('Font')
    expect(panel.getAttribute('role')).toBe('menu')
    // Thai fonts come first, then international ones; every font is drawn in its own face.
    const headings = [...panel.querySelectorAll('.ddt-tb-heading')].map((h) => h.textContent)
    expect(headings).toEqual(['Thai fonts', 'International fonts'])
    click(menuItem(panel, 'Prompt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontFamily).toBe('"Prompt", sans-serif')
    expect(button('Font').textContent).toContain('Prompt')
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
    // Back to the default.
    click(menuItem(openMenu('Font'), 'Default'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontFamily ?? null).toBeNull()
  })

  it('lists the requested Thai and international fonts', () => {
    toolbar = createToolbar({ element: host, editor })
    const names = [...openMenu('Font').querySelectorAll('.ddt-tb-item')].map((b) => b.textContent?.trim())
    for (const name of [
      'Times New Roman', 'Arial', 'Calibri', 'Helvetica', 'Roboto', 'Inter', 'Open Sans', 'Lato', 'Quicksand',
      'TH Sarabun New', 'Angsana New', 'Cordia New', 'Prompt', 'Kanit', 'IBM Plex Sans Thai', 'Noto Sans Thai', 'Sarabun', 'Bai Jamjuree', 'Taviraj',
    ]) {
      expect(names, name).toContain(name)
    }
  })

  it('sets the font size', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontSize).toBe(24)
    expect(menuItem(openMenu('Font size'), '24 pt').getAttribute('aria-checked')).toBe('true')
  })

  it('sets the line spacing of the page', () => {
    toolbar = createToolbar({ element: host, editor })
    const panel = openMenu('Line spacing')
    click(menuItem(panel, '2'))
    expect(editor.getLayout().lineHeight).toBe(2)
  })

  it('sets the margins of the page', () => {
    toolbar = createToolbar({ element: host, editor })
    click(menuItem(openMenu('Page margins'), 'Narrow (12.7 mm)'))
    expect(editor.getLayout().marginsMm).toEqual({ top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 })
    expect(menuItem(openMenu('Page margins'), 'Narrow (12.7 mm)').getAttribute('aria-checked')).toBe('true')
  })

  it('closes a menu with Escape and with a press outside', () => {
    toolbar = createToolbar({ element: host, editor })
    openMenu('Font size')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
    openMenu('Font size')
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
  })
})

describe('createToolbar: view / edit', () => {
  it('switches the editor and disables the editing controls in view mode', async () => {
    toolbar = createToolbar({ element: host, editor })
    expect(button('Edit').getAttribute('aria-pressed')).toBe('true')
    click(button('View (read only)'))
    await tick()
    expect(editor.tiptap.isEditable).toBe(false)
    expect(button('View (read only)').getAttribute('aria-pressed')).toBe('true')
    expect(button('Bold').disabled).toBe(true)
    expect(button('Font').disabled).toBe(true)
    // The switch itself stays usable.
    expect(button('Edit').disabled).toBe(false)
    click(button('Edit'))
    await tick()
    expect(editor.tiptap.isEditable).toBe(true)
    expect(button('Bold').disabled).toBe(false)
  })

  it('hands the decision to onModeChange when it is given', () => {
    const onModeChange = vi.fn()
    toolbar = createToolbar({ element: host, editor, onModeChange })
    click(button('View (read only)'))
    expect(onModeChange).toHaveBeenCalledWith('view')
    expect(editor.tiptap.isEditable).toBe(true)
  })
})

describe('<docs-designer-template toolbar>', () => {
  afterEach(() => {
    registerToolbar(null)
  })

  it('ignores the attribute until a toolbar is registered, then shows it', () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.setAttribute('toolbar', '')
    document.body.append(el)
    expect(el.querySelector('.ddt-toolbar')).toBeNull()
    registerToolbar(createToolbar)
    expect(el.querySelector('.ddt-toolbar')).not.toBeNull()
    el.removeAttribute('toolbar')
    expect(el.querySelector('.ddt-toolbar')).toBeNull()
    el.remove()
  })

  it('takes the toolbar options from the toolbarOptions property and rebuilds when they change', () => {
    registerToolbar(createToolbar)
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbar = true
    el.toolbarOptions = { items: ['bold'] }
    document.body.append(el)
    expect(el.querySelectorAll('.ddt-toolbar button').length).toBe(1)
    el.toolbarOptions = { items: ['bold', 'italic'] }
    expect(el.querySelectorAll('.ddt-toolbar button').length).toBe(2)
    expect(el.querySelectorAll('.ddt-toolbar').length).toBe(1)
    el.remove()
  })

  it('types the toolbarOptions property as the toolbar options (a misspelled key is a compile error)', () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbarOptions = { items: ['bold'], fontSizes: [12, 14] }
    // @ts-expect-error `item` is not a toolbar option (the key is `items`)
    el.toolbarOptions = { item: ['bold'] }
    // @ts-expect-error the element supplies `editor` itself
    el.toolbarOptions = { editor: null }
    el.toolbarOptions = null
    expect(el.toolbarOptions).toBeNull()
  })

  it('keeps the toolbar in step with the mode attribute and is removed with the element', async () => {
    registerToolbar(createToolbar)
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbar = true
    document.body.append(el)
    const bold = el.querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!
    // Formatting buttons wake up once the person has put the caret in the text.
    expect(bold.disabled).toBe(true)
    el.querySelector('.ProseMirror')!.dispatchEvent(new FocusEvent('focus'))
    await tick()
    expect(bold.disabled).toBe(false)
    el.mode = 'view'
    expect(bold.disabled).toBe(true)
    click(el.querySelector('button[aria-label="Edit"]')!)
    expect(el.mode).toBe('edit')
    await tick()
    expect(bold.disabled).toBe(false)
    el.remove()
    expect(document.head.querySelector('style[data-ddt-toolbar]')).toBeNull()
  })
})

describe('createToolbar: word-processor behaviour', () => {
  const twoSizes = {
    version: 'doc@1',
    layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.15 },
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'big', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: 24 } }] },
            { type: 'text', text: ' plain' },
          ],
        },
        { type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: 'second' }] },
      ],
    },
  } as const

  it('keeps the formatting controls disabled until the person focuses or selects text', async () => {
    toolbar = createToolbarRaw({ element: host, editor, items: ['bold', 'fontSize', 'undo'] })
    expect(button('Bold').disabled).toBe(true)
    expect(button('Font size').disabled).toBe(true)
    selectAll()
    await tick()
    expect(button('Bold').disabled).toBe(false)
    expect(button('Font size').disabled).toBe(false)
  })

  it('shows "mixed" for bold on partly bold text and a Mixed sizes read-out for several sizes', async () => {
    editor.setValue(twoSizes as never)
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'fontSize'] })
    editor.tiptap.commands.setTextSelection({ from: 1, to: 9 })
    toolbar.update()
    expect(button('Bold').getAttribute('aria-pressed')).toBe('mixed')
    expect(button('Font size').querySelector('.ddt-tb-size')!.textContent).toBe('Mixed sizes')
    const panel = openMenu('Font size')
    expect(menuItem(panel, 'Mixed sizes').disabled).toBe(true)
    click(menuItem(panel, '20 pt'))
    await tick()
    expect(button('Font size').querySelector('.ddt-tb-size')!.textContent).toBe('20')
  })

  it('treats 16 pt as the default: choosing it removes the size instead of storing it', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontSize).toBe(24)
    click(menuItem(openMenu('Font size'), '16 pt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontSize ?? null).toBeNull()
    expect(menuItem(openMenu('Font size'), '16 pt').getAttribute('aria-checked')).toBe('true')
    expect([...host.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent!.trim())).toEqual(['10 pt', '11 pt', '12 pt', '14 pt', '16 pt', '18 pt', '20 pt', '22 pt', '24 pt', '28 pt', '36 pt'])
  })

  it('presses no alignment button when the selection has different alignments', async () => {
    editor.setValue(twoSizes as never)
    toolbar = createToolbar({ element: host, editor, items: ['alignLeft', 'alignCenter'] })
    selectAll()
    toolbar.update()
    expect(button('Align left').getAttribute('aria-pressed')).toBe('false')
    expect(button('Center').getAttribute('aria-pressed')).toBe('false')
  })

  it('shows the keyboard shortcut in the tooltip', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'undo'] })
    expect(button('Bold').title).toMatch(/^Bold · (⌘|Ctrl\+)B$/)
    expect(button('Undo').title).toMatch(/^Undo \((⌘|Ctrl\+)Z\)$/)
  })

  it('moves between the buttons with the arrow keys, Home and End', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'italic', 'underline'] })
    const key = (el: Element, k: string): void => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
    }
    button('Bold').focus()
    key(button('Bold'), 'ArrowRight')
    expect(document.activeElement).toBe(button('Italic'))
    key(button('Italic'), 'End')
    expect(document.activeElement).toBe(button('Underline'))
    key(button('Underline'), 'ArrowRight')
    expect(document.activeElement).toBe(button('Bold'))
    key(button('Bold'), 'ArrowLeft')
    expect(document.activeElement).toBe(button('Underline'))
  })
})

describe('createToolbar: margins and line spacing like a word processor', () => {
  it('offers the five margin presets with their own side values', () => {
    toolbar = createToolbar({ element: host, editor, items: ['margins'] })
    const panel = openMenu('Page margins')
    const labels = [...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent!.trim())
    expect(labels).toEqual(['Normal (25.4 mm)', 'Narrow (12.7 mm)', 'Moderate (25.4 / 19.05 mm)', 'Wide (25.4 / 50.8 mm)', 'Office 2003 (25.4 / 31.75 mm)', 'Custom…'])
    click(menuItem(panel, 'Moderate (25.4 / 19.05 mm)'))
    expect(editor.getLayout().marginsMm).toEqual({ top: 25.4, right: 19.05, bottom: 25.4, left: 19.05 })
  })

  it('marks Custom when the margins match no preset, and its fields change the margins', () => {
    toolbar = createToolbar({ element: host, editor, items: ['margins'] })
    const panel = openMenu('Page margins')
    const custom = menuItem(panel, 'Custom…')
    expect(custom.getAttribute('aria-checked')).toBe('true') // the sample page has 20 mm margins
    click(custom)
    const fields = [...panel.querySelectorAll<HTMLInputElement>('.ddt-tb-field input')]
    expect(fields.length).toBe(4)
    fields[0]!.value = '30.5'
    fields[0]!.dispatchEvent(new Event('input', { bubbles: true }))
    fields[3]!.value = '999'
    fields[3]!.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().marginsMm.top).toBe(30.5)
    expect(editor.getLayout().marginsMm.left).toBe(60) // clamped to 5..60 mm
  })

  it('has the line spacings 1, 1.15, 1.5, 2 and a Custom field that takes 0.8 to 3', () => {
    toolbar = createToolbar({ element: host, editor, items: ['lineSpacing'] })
    const panel = openMenu('Line spacing')
    expect([...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent!.trim())).toEqual(['1', '1.15', '1.5', '2', 'Custom…'])
    click(menuItem(panel, 'Custom…'))
    const input = panel.querySelector<HTMLInputElement>('.ddt-tb-field input')!
    input.value = '1.75'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().lineHeight).toBe(1.75)
    input.value = '9'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().lineHeight).toBe(3)
  })
})
