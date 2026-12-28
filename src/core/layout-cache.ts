import type { Node as PMNode } from '@tiptap/pm/model'
import type { Block, BlockLayout } from './measure.js'

/** Stands for "no block above" (the top of the first page). */
const TOP = {} as PMNode

/**
 * What is kept from the last layout, so that an edit only measures what it changed. A block that did not change is the same node
 * object; what it looks like also depends on the lists and quotes around it, and the gap above it on the block over it, so both are
 * part of what is looked up.
 */
export class LayoutCache {
  private layouts = new WeakMap<PMNode, Map<string, BlockLayout | null>>()
  private gaps = new WeakMap<PMNode, WeakMap<PMNode, Map<string, number>>>()
  private contexts = new WeakMap<PMNode, string>()

  private context(block: Block): string {
    let out = ''
    for (const a of block.ancestors) {
      let own = this.contexts.get(a.node)
      if (own === undefined) {
        own = `${a.node.type.name}${JSON.stringify(a.node.attrs)}>`
        this.contexts.set(a.node, own)
      }
      out += own
    }
    return out
  }

  clear(): void {
    this.layouts = new WeakMap()
    this.gaps = new WeakMap()
  }

  /** Undefined: not measured. Null: measured, and it has nothing on the page. */
  layout(block: Block): BlockLayout | null | undefined {
    return this.layouts.get(block.node)?.get(this.context(block))
  }

  setLayout(block: Block, layout: BlockLayout | null): void {
    let entry = this.layouts.get(block.node)
    if (!entry) this.layouts.set(block.node, (entry = new Map()))
    entry.set(this.context(block), layout)
  }

  forget(block: Block): void {
    this.layouts.get(block.node)?.delete(this.context(block))
  }

  private gapKey(above: Block | null, block: Block): [PMNode, string] {
    return [above ? above.node : TOP, `${above ? this.context(above) : '^'}|${this.context(block)}`]
  }

  gap(above: Block | null, block: Block): number | undefined {
    const [node, context] = this.gapKey(above, block)
    return this.gaps.get(block.node)?.get(node)?.get(context)
  }

  setGap(above: Block | null, block: Block, gap: number): void {
    const [node, context] = this.gapKey(above, block)
    let byAbove = this.gaps.get(block.node)
    if (!byAbove) this.gaps.set(block.node, (byAbove = new WeakMap()))
    let byContext = byAbove.get(node)
    if (!byContext) byAbove.set(node, (byContext = new Map()))
    byContext.set(context, gap)
  }
}

/** The index of the block that a position belongs to: the block it is in, or the one right after it (a break before a list is that of its first block). */
export function blockAt(blocks: readonly Block[], pos: number): number {
  let lo = 0
  let hi = blocks.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const b = blocks[mid] as Block
    if (b.pos + b.node.nodeSize > pos) hi = mid
    else lo = mid + 1
  }
  return lo
}
