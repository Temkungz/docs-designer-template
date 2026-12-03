// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { Editor, getSchema } from '@tiptap/core'
import { createExtensions } from '../../src/core/extensions/index.js'
import { KNOWN_MARK_TYPES, KNOWN_NODE_TYPES, fromEditorContent, normalizeDocument, toEditorContent, validateDocument, type JsonNode } from '../../src/spec/index.js'
import { FIXTURE_NAMES, loadFixture, type FixtureName } from '../fixtures/index.js'
import { canon } from './helpers.js'

let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
})

describe('KNOWN_NODE_TYPES / KNOWN_MARK_TYPES', () => {
  it('match the schema built by createExtensions()', () => {
    const schema = getSchema(createExtensions())
    expect([...KNOWN_NODE_TYPES].sort()).toEqual(Object.keys(schema.nodes).sort())
    expect([...KNOWN_MARK_TYPES].sort()).toEqual(Object.keys(schema.marks).sort())
  })
})

describe.each(FIXTURE_NAMES)('fixture %s through a real editor', (name: FixtureName) => {
  it('loads, and saving gives back the original document', () => {
    const fixture = loadFixture(name)
    editor = new Editor({ extensions: createExtensions(), content: toEditorContent(fixture.content) })
    const saved = fromEditorContent(editor.getJSON())
    expect(canon(saved)).toEqual(canon(fixture.content))
  })

  it('stays valid after normalizeDocument(saved)', () => {
    const fixture = loadFixture(name)
    editor = new Editor({ extensions: createExtensions(), content: toEditorContent(fixture.content) })
    const doc = normalizeDocument({ ...fixture, content: fromEditorContent(editor.getJSON()) })
    expect(validateDocument(doc)).toEqual({ ok: true, errors: [] })
  })
})

describe('unknown nodes in a real editor', () => {
  const unknownNodes = (node: JsonNode, out: JsonNode[] = []): JsonNode[] => {
    if (node.type === 'unknownBlock' || node.type === 'unknownInline') out.push(node)
    node.content?.forEach((c) => unknownNodes(c, out))
    return out
  }

  it('turns up as opaque nodes, restores raw exactly and renders a chip with data-unknown-type', () => {
    const fixture = loadFixture('unknown-nodes')
    const forEditor = toEditorContent(fixture.content)
    const expectedRaws = unknownNodes(forEditor).map((n) => n.attrs?.raw)
    expect(expectedRaws.length).toBeGreaterThanOrEqual(7)

    editor = new Editor({ extensions: createExtensions(), content: forEditor })
    const inEditor = unknownNodes(editor.getJSON())
    expect(inEditor.map((n) => n.attrs?.raw)).toEqual(expectedRaws)
    expect(fromEditorContent(editor.getJSON()).content?.length).toBe(fixture.content.content?.length)

    const html = editor.getHTML()
    expect(html).toContain('data-unknown-type="customWidget"')
    expect(html).toContain('data-unknown-type="widgetBadge"')
  })

  it('survive editing around them and a copy through HTML', () => {
    const fixture = loadFixture('unknown-nodes')
    editor = new Editor({ extensions: createExtensions(), content: toEditorContent(fixture.content) })
    editor.commands.setTextSelection(3)
    editor.commands.insertContent('\u0e01')
    const saved = fromEditorContent(editor.getJSON())
    expect(JSON.stringify(saved)).toContain('"customer.name"')

    const copy = new Editor({ extensions: createExtensions(), content: editor.getHTML() })
    const raws = unknownNodes(copy.getJSON()).map((n) => n.attrs?.raw)
    expect(raws).toEqual(unknownNodes(editor.getJSON()).map((n) => n.attrs?.raw))
    copy.destroy()
  })
})
