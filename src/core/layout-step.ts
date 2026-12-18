import type { Node as PMNode, Schema } from '@tiptap/pm/model'
import { Step, StepMap, StepResult } from '@tiptap/pm/transform'
import type { PageLayout } from '../spec/index.js'

const clone = (layout: PageLayout): PageLayout => ({ ...layout, marginsMm: { ...layout.marginsMm } })

/**
 * A change of the page layout (paper size, margins, line spacing) as a step of the undo history.
 *
 * The layout is not part of the ProseMirror document, so the history knows nothing of it. This step changes no node: it only
 * carries the layout before and after, so that the history can keep it in order with the typing around it and undo and redo it
 * (the editor sets the layout from the steps of every transaction). `epoch` ends with `setValue()`: a layout step left over from
 * the document that was there before must not put its page layout on the new one.
 */
export class LayoutStep extends Step {
  readonly from: PageLayout
  readonly to: PageLayout

  constructor(from: PageLayout, to: PageLayout, readonly epoch: number) {
    super()
    this.from = clone(from)
    this.to = clone(to)
  }

  apply(doc: PMNode): StepResult {
    return StepResult.ok(doc)
  }

  invert(): LayoutStep {
    return new LayoutStep(this.to, this.from, this.epoch)
  }

  override getMap(): StepMap {
    return StepMap.empty
  }

  map(): LayoutStep {
    return this
  }

  override toJSON(): { stepType: string; from: PageLayout; to: PageLayout; epoch: number } {
    return { stepType: 'ddtLayout', from: this.from, to: this.to, epoch: this.epoch }
  }

  static override fromJSON(_schema: Schema, json: { from: PageLayout; to: PageLayout; epoch?: number }): LayoutStep {
    return new LayoutStep(json.from, json.to, json.epoch ?? 0)
  }
}

try {
  Step.jsonID('ddtLayout', LayoutStep)
} catch {
  // The module was loaded twice (two bundles on one page): the first registration serves both.
}
