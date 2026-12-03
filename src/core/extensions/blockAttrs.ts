import type { Node as PMNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'

/** Text blocks that carry paragraph-level formatting (alignment, indent) and an id. */
export const TEXT_BLOCK_TYPES = ['paragraph', 'heading'] as const

/**
 * Calls `compute` for every paragraph/heading touched by the range and writes the attributes it returns.
 * Returns true when at least one block was visited (so the command counts as applicable).
 */
export function updateTextBlocks(
  tr: Transaction,
  from: number,
  to: number,
  compute: (node: PMNode) => Record<string, unknown> | null,
): boolean {
  let visited = false
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!(TEXT_BLOCK_TYPES as readonly string[]).includes(node.type.name)) return true
    visited = true
    const patch = compute(node)
    if (patch) {
      for (const [key, value] of Object.entries(patch)) {
        if (node.attrs[key] !== value) tr.setNodeAttribute(pos, key, value)
      }
    }
    return false
  })
  return visited
}
