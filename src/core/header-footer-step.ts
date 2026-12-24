import type { Node as PMNode, Schema } from '@tiptap/pm/model'
import { Step, StepMap, StepResult } from '@tiptap/pm/transform'
import { cloneHeaderFooter, type HeaderFooterJson } from '../spec/index.js'

/**
 * A change of the header and the footer of the pages as a step of the undo history (since 0.30.0), like `LayoutStep` is for the page layout.
 *
 * The header and the footer are not part of the ProseMirror document, so the history knows nothing of them. This step changes no node: it carries
 * what they were and what they are, so that the history keeps the change in order with the typing around it and can undo and redo it (the editor
 * sets the header and the footer from the steps of every transaction). `epoch` ends with `setValue()`, as for `LayoutStep`. `quiet` is for the step
 * that records a change that was already told to the host (the typing in a header, put into the history when the header is closed): the step that
 * undoes it is not quiet, so `onChange` hears the undo.
 */
export class HeaderFooterStep extends Step {
  readonly from: HeaderFooterJson | undefined
  readonly to: HeaderFooterJson | undefined

  constructor(from: HeaderFooterJson | undefined, to: HeaderFooterJson | undefined, readonly epoch: number, readonly quiet = false) {
    super()
    this.from = cloneHeaderFooter(from)
    this.to = cloneHeaderFooter(to)
  }

  apply(doc: PMNode): StepResult {
    return StepResult.ok(doc)
  }

  invert(): HeaderFooterStep {
    return new HeaderFooterStep(this.to, this.from, this.epoch, false)
  }

  override getMap(): StepMap {
    return StepMap.empty
  }

  map(): HeaderFooterStep {
    return this
  }

  override toJSON(): { stepType: string; from: HeaderFooterJson | null; to: HeaderFooterJson | null; epoch: number } {
    return { stepType: 'ddtHeaderFooter', from: this.from ?? null, to: this.to ?? null, epoch: this.epoch }
  }

  static override fromJSON(_schema: Schema, json: { from: HeaderFooterJson | null; to: HeaderFooterJson | null; epoch?: number }): HeaderFooterStep {
    return new HeaderFooterStep(json.from ?? undefined, json.to ?? undefined, json.epoch ?? 0)
  }
}

try {
  Step.jsonID('ddtHeaderFooter', HeaderFooterStep)
} catch {
  // The module was loaded twice (two bundles on one page): the first registration serves both.
}
