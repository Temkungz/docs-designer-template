import { Extension, Node } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/** The names of the two fields of a header and a footer: they stand in a paragraph like a letter and show the number of the page and of the pages. */
export const HEADER_FOOTER_FIELD_NAMES = ['pageNumber', 'pageCount'] as const
export type HeaderFooterFieldName = (typeof HEADER_FOOTER_FIELD_NAMES)[number]

const fieldNode = (name: HeaderFooterFieldName) =>
  Node.create({
    name,
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    parseHTML: () => [{ tag: `span[data-ddt-field="${name}"]` }],
    // The number is drawn by the stylesheet from `data-n` (set by `HeaderFooterFieldNumbers`), so the node holds no text and copies as a field.
    renderHTML: () => ['span', { class: 'ddt-hf-field', 'data-ddt-field': name }],
  })

export const PageNumberField = fieldNode('pageNumber')
export const PageCountField = fieldNode('pageCount')

export const fieldNumbersKey = new PluginKey('ddtHfFieldNumbers')

/**
 * Shows what a field of the header or footer being edited stands for on the page it is edited on: the number of the page and the number of pages
 * (`storage.page`, `storage.pages`; call `refresh()` after changing them). The fields of a document are real numbers on every page, never stored.
 */
export const HeaderFooterFieldNumbers = Extension.create({
  name: 'headerFooterFieldNumbers',

  addStorage() {
    return { page: 1, pages: 1 }
  },

  addProseMirrorPlugins() {
    const storage = this.storage as { page: number; pages: number }
    return [
      new Plugin({
        key: fieldNumbersKey,
        props: {
          decorations: (state) => {
            const found: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (node.type.name === 'pageNumber') found.push(Decoration.node(pos, pos + node.nodeSize, { 'data-n': String(storage.page) }))
              else if (node.type.name === 'pageCount') found.push(Decoration.node(pos, pos + node.nodeSize, { 'data-n': String(storage.pages) }))
              return true
            })
            return DecorationSet.create(state.doc, found)
          },
        },
      }),
    ]
  },
})
