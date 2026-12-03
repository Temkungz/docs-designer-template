import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { ReplaceStep } from '@tiptap/pm/transform'
import type { JsonNode } from '../../spec/index.js'
import { TEXT_BLOCK_TYPES } from './blockAttrs.js'

/**
 * Stable paragraph ids.
 *
 * Rules (the same pure planner is used for stored JSON and for the live editor):
 *  1. Blocks that already have a unique id keep it.
 *  2. A block without an id, or whose id was already used earlier in the document, gets a new one.
 *  3. New ids are a hash of `ordinal | text` (+ a counter when two blocks would collide), so loading the
 *     same JSON twice always produces the same ids.
 *  4. Ids minted while editing (split / paste) also mix in an editor-local counter, so an id that
 *     belonged to a deleted paragraph is not handed to a different paragraph later.
 */

const FNV_PRIME = 16777619
const SEEDS = [0x811c9dc5, 0x1b873593] as const

function fnv(text: string, seed: number): number {
  let hash = seed >>> 0
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, FNV_PRIME) >>> 0
  }
  // final avalanche so similar short strings still differ in every nibble
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x85ebca6b) >>> 0
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0
  hash ^= hash >>> 16
  return hash >>> 0
}

/** `p` + 16 hex digits derived only from `seed`. */
export function deriveParaId(seed: string): string {
  return 'p' + SEEDS.map((s) => fnv(seed, s).toString(16).padStart(8, '0')).join('')
}

export interface ParaIdBlock {
  id: string | null
  text: string
}

/**
 * Decides which blocks need a new id. Returns an array the same length as `blocks`:
 * the new id for blocks that must change, `null` for blocks that keep what they have.
 */
export function planParaIds(blocks: readonly ParaIdBlock[], salt = ''): (string | null)[] {
  const used = new Set<string>()
  const needs: number[] = []
  blocks.forEach((block, i) => {
    if (block.id && !used.has(block.id)) used.add(block.id)
    else needs.push(i)
  })
  const result: (string | null)[] = blocks.map(() => null)
  for (const i of needs) {
    const base = `${i}|${blocks[i]?.text ?? ''}${salt ? `|${salt}` : ''}`
    let attempt = 0
    let id = deriveParaId(base)
    while (used.has(id)) {
      attempt += 1
      id = deriveParaId(`${base}#${attempt}`)
    }
    used.add(id)
    result[i] = id
  }
  return result
}

function jsonText(node: JsonNode): string {
  if (typeof node.text === 'string') return node.text
  return Array.isArray(node.content) ? node.content.map(jsonText).join('') : ''
}

/**
 * Pure version for stored JSON: fills every missing / duplicate `attrs.paraId` deterministically.
 * Does not mutate the input. Gives the same ids a freshly loaded editor would produce.
 */
export function assignParaIds(json: JsonNode): JsonNode {
  const clone = JSON.parse(JSON.stringify(json)) as JsonNode
  const blocks: JsonNode[] = []
  const walk = (node: JsonNode): void => {
    if (node.type && (TEXT_BLOCK_TYPES as readonly string[]).includes(node.type)) {
      blocks.push(node)
      return
    }
    node.content?.forEach(walk)
  }
  walk(clone)
  const plan = planParaIds(blocks.map((b) => ({ id: typeof b.attrs?.paraId === 'string' ? b.attrs.paraId : null, text: jsonText(b) })))
  blocks.forEach((block, i) => {
    const id = plan[i]
    if (id) block.attrs = { ...block.attrs, paraId: id }
  })
  return clone
}

function collectBlocks(doc: PMNode): { pos: number; block: ParaIdBlock }[] {
  const out: { pos: number; block: ParaIdBlock }[] = []
  doc.descendants((node, pos) => {
    if (!(TEXT_BLOCK_TYPES as readonly string[]).includes(node.type.name)) return true
    const id = node.attrs.paraId
    out.push({ pos, block: { id: typeof id === 'string' && id ? id : null, text: node.textContent } })
    return false
  })
  return out
}

/** True when a transaction replaced the whole document (a load, e.g. `setContent`). */
function replacedWholeDoc(tr: Transaction): boolean {
  return tr.steps.some((step, i) => {
    const before = tr.docs[i]
    return step instanceof ReplaceStep && before !== undefined && (step as unknown as { from: number }).from === 0 && (step as unknown as { to: number }).to === before.content.size
  })
}

function buildFixTransaction(state: EditorState, salt: string): Transaction | null {
  const blocks = collectBlocks(state.doc)
  const plan = planParaIds(
    blocks.map((b) => b.block),
    salt,
  )
  let tr: Transaction | null = null
  blocks.forEach((b, i) => {
    const id = plan[i]
    if (!id) return
    tr ??= state.tr
    tr.setNodeAttribute(b.pos, 'paraId', id)
  })
  return tr
}

const pluginKey = new PluginKey('paraId')

declare module '@tiptap/core' {
  interface Storage {
    paraId: { counter: number }
  }
}

/** Adds the `paraId` attribute (and keeps it unique) on paragraphs and headings. */
export const ParaId = Extension.create({
  name: 'paraId',

  addStorage() {
    return { counter: 0 }
  },

  addGlobalAttributes() {
    return [
      {
        types: [...TEXT_BLOCK_TYPES],
        attributes: {
          paraId: {
            default: null,
            // The new half of a split paragraph must not inherit the id of the old half.
            keepOnSplit: false,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-para-id') || null,
            renderHTML: (attributes: Record<string, unknown>) =>
              typeof attributes.paraId === 'string' && attributes.paraId ? { 'data-para-id': attributes.paraId } : {},
          },
        },
      },
    ]
  },

  onBeforeCreate() {
    // JSON content given to the constructor gets its ids before the first render (no async gap).
    const content = this.editor.options.content as unknown
    if (content && typeof content === 'object' && (content as JsonNode).type === 'doc') {
      this.editor.options.content = assignParaIds(content as JsonNode) as typeof this.editor.options.content
    }
  },

  onCreate() {
    // HTML content (or anything else that reached the editor without ids).
    const tr = buildFixTransaction(this.editor.state, '')
    if (tr) {
      tr.setMeta('addToHistory', false).setMeta('preventUpdate', true).setMeta('paraIdFix', true)
      this.editor.view.dispatch(tr)
    }
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    return [
      new Plugin({
        key: pluginKey,
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((t) => t.docChanged)) return null
          const isLoad = transactions.some(replacedWholeDoc)
          const salt = isLoad ? '' : String((storage.counter += 1))
          const tr = buildFixTransaction(newState, salt)
          if (!tr) return null
          tr.setMeta('addToHistory', false).setMeta('paraIdFix', true)
          if (transactions.some((t) => t.getMeta('preventUpdate'))) tr.setMeta('preventUpdate', true)
          return tr
        },
      }),
    ]
  },
})
