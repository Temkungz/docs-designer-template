import { NodeSelection } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import type { EditorView } from '@tiptap/pm/view'
import type { DocumentEditor } from '../core/index.js'

/** The margin ProseMirror keeps between the caret and the edge of the window when it scrolls to it (px). The same is kept below the strip. */
const GAP_PX = 5
/**
 * How long a touch screen waits before the caret is looked at (ms). Safari on a phone puts a strip that stays at the top, and the visible part of
 * the page, where they belong only some moments after a script has scrolled.
 */
const SETTLE_MS = 300
/**
 * How much of a table cell that a selection of cells has reached is brought out from under the strip at most (px): all of a low cell, the
 * lower part of a tall one, so that the pages do not jump to the start of a cell that is longer than the screen.
 */
const CELL_PX = 150

/** The box a node is shown in: its slot, when another component holds it, or its parent. */
const parentOf = (node: Element): Element | null => node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as Partial<ShadowRoot>).host ?? null

/** The boxes around `node` that scroll or cut off what does not fit in them, the nearest first. The window is not one of them. */
function boxesAround(node: Element, win: Window): HTMLElement[] {
  const { body, documentElement: root } = node.ownerDocument
  const cuts = (box: Element): boolean => /^(auto|scroll|overlay|hidden)$/.test(win.getComputedStyle(box).overflowY)
  const boxes: HTMLElement[] = []
  for (let box = parentOf(node); box && box !== root; box = parentOf(box)) {
    // While <html> has no overflow of its own, that of <body> is the window's, and <body> itself cuts nothing off.
    if ((box !== body || cuts(root)) && cuts(box)) boxes.push(box as HTMLElement)
  }
  return boxes
}

/** True where the page, or a box around the text, scrolls smoothly: ProseMirror's scroll is then still on its way when it returns. */
function scrollsSmoothly(view: EditorView, win: Window): boolean {
  return [view.dom.ownerDocument.documentElement, ...boxesAround(view.dom, win)].some((box) => win.getComputedStyle(box).scrollBehavior === 'smooth')
}

/** A box in the window. */
interface Target {
  top: number
  bottom: number
  left: number
  right: number
  /** Set for a picture or a table cell: of these a part will do, the lower one, of at most this height (px). A caret's line is taken whole. */
  part?: number
}

/** What must not stay under the strip: the caret, or a selected picture, or the table cell that a selection of cells has reached. */
function caretRect(view: EditorView): Target | undefined {
  const { selection } = view.state
  const node = selection instanceof NodeSelection ? selection.from : selection instanceof CellSelection ? selection.$headCell.pos : null
  if (node === null) return view.coordsAtPos(selection.head, 1)
  const box = (view.nodeDOM(node) as Partial<Element> | null)?.getBoundingClientRect?.()
  return box && { top: box.top, bottom: box.bottom, left: box.left, right: box.right, part: selection instanceof CellSelection ? CELL_PX : Infinity }
}

/** Moves the pages down by what the strip that stays at the top hides of the caret. True: they were moved. */
function uncover(editor: DocumentEditor, view: EditorView, strip: HTMLElement): boolean {
  const doc = view.dom.ownerDocument
  const win = doc.defaultView
  // Not for a text that has been left since (the header or footer was opened right after, or closed).
  if (!win || view.isDestroyed || !strip.isConnected || editor.getActiveEditor().view !== view) return false
  const style = win.getComputedStyle(strip)
  const bar = strip.getBoundingClientRect()
  const sticky = style.position === 'sticky'
  // Only a strip that stays at the top: one that a page's own styles keep at the bottom covers nothing above it.
  if (sticky ? style.top === 'auto' : style.position !== 'fixed' || bar.top + bar.bottom > doc.documentElement.clientHeight) return false
  const rect = caretRect(view)
  // Safari on a phone with its keyboard open can have the strip above the window: then the edge of the window is what the caret must be below.
  const edge = Math.max(bar.bottom, 0)
  if (!rect || bar.height === 0 || rect.top >= edge || rect.right < bar.left || rect.left > bar.right) return false
  // The boxes around the text that are to be scrolled, the nearest first: the element itself, a box of the page, the body.
  const boxes = boxesAround(view.dom, win)
  // The box the strip sticks to, when that is not the window. What scrolls around it takes the strip along with the line and would uncover
  // nothing, so neither the boxes further out nor the window are moved.
  const port = sticky ? boxesAround(strip, win)[0] : undefined
  const end = port ? boxes.indexOf(port) + 1 : 0
  const moved = (end ? boxes.slice(0, end) : boxes).filter((box) => win.getComputedStyle(box).overflowY !== 'hidden')
  // Where the strip ends when all of it shows. It can be partly off the window (the element ends here, or Safari's keyboard is open) and comes
  // back as the pages scroll, so the line goes below all of it.
  let whole = 0
  if (sticky) {
    // A zoom or a transform around the strip makes its `top` and the padding of its box larger or smaller too.
    const scale = strip.offsetHeight ? bar.height / strip.offsetHeight : 1
    const from = port ? port.getBoundingClientRect().top + (port.clientTop + parseFloat(win.getComputedStyle(port).paddingTop)) * scale : 0
    whole = from + parseFloat(style.top) * scale + bar.height
  }
  // How far down the line can go and still be seen: the window, or the end of a box that will scroll its own text.
  let floor = win.visualViewport?.height ?? doc.documentElement.clientHeight
  for (const box of moved) if (box.scrollTop > 0) floor = Math.min(floor, box.getBoundingClientRect().bottom)
  let height = Math.min(rect.bottom - rect.top, rect.part ?? Infinity)
  const below = whole > edge && whole + height <= floor ? whole : edge
  // A picture or a cell that there is no room for is brought out as far as it fits. With no room for the line of a caret below the strip (a
  // very short window, a very tall line) the pages stay where the editor put them.
  if (rect.part) height = Math.min(height, floor - below)
  if (height <= 0 || below + height > floor) return false
  // Where its lower part, as much as there is to show, is out already, nothing is moved.
  const top = rect.bottom - height
  if (top >= edge) return false
  // The gap under the strip gives way where there is only just room.
  let hidden = below + Math.min(GAP_PX, floor - below - height) - top
  for (const box of moved) {
    if (hidden <= 0.5) break
    // In a box that a zoom or a transform makes larger or smaller, a px of its scroll is not a px of the window.
    const scale = box.offsetHeight ? box.getBoundingClientRect().height / box.offsetHeight : 1
    const from = box.scrollTop
    box.scrollBy({ top: -hidden / scale, behavior: 'instant' })
    hidden -= (from - box.scrollTop) * scale
  }
  if (!end && hidden > 0.5) win.scrollBy({ top: -hidden, behavior: 'instant' })
  return true
}

/**
 * ProseMirror scrolls the caret into the window after typing, the arrow keys, undo and so on, not knowing that the toolbar and the ruler
 * stay over the top of it, so the caret could stay under them. This looks again after each of those scrolls, in the text and in an open
 * header or footer.
 */
export function keepCaretClear(editor: DocumentEditor, strip: HTMLElement): void {
  const watched = new WeakSet<DocumentEditor['tiptap']>()
  let waiting = false
  let latest: EditorView
  /**
   * One look, some moments from now. A look that is on its way is not put off by the next key, so that someone who types without a pause gets it
   * too. A finger or a wheel on the page calls it off: the person is scrolling, and the caret is not to be fetched back. A look that moved the
   * pages is followed by another (`more` times at most): that very scroll can make Safari move the strip over the caret again.
   */
  const lookLater = (win: Window, more = 2): void => {
    if (waiting) return
    waiting = true
    const callers = ['pointerdown', 'wheel'] as const
    const end = (): void => {
      waiting = false
      win.clearTimeout(timer)
      for (const name of callers) win.removeEventListener(name, end, true)
    }
    const timer = win.setTimeout(() => {
      end()
      if (uncover(editor, latest, strip) && more > 0) lookLater(win, more - 1)
    }, SETTLE_MS)
    for (const name of callers) win.addEventListener(name, end, { capture: true, passive: true })
  }
  const watch = (tiptap: DocumentEditor['tiptap']): void => {
    if (watched.has(tiptap)) return
    watched.add(tiptap)
    // A double click or a drag with the mouse asks for a scroll too, and the pages must not move under the pointer.
    let byPointer = false
    tiptap.on('beforeTransaction', ({ transaction }) => {
      byPointer = Boolean(transaction.getMeta('pointer'))
    })
    const props = tiptap.options.editorProps
    const previous = props.handleScrollToSelection
    tiptap.setOptions({
      editorProps: {
        ...props,
        handleScrollToSelection(view) {
          if (previous?.call(this, view)) return true
          const win = view.dom.ownerDocument.defaultView
          if (!win || byPointer) return false
          latest = view
          // Right after ProseMirror's own scroll, before the screen is drawn.
          queueMicrotask(() => {
            if (view.isDestroyed) return
            // That scroll does not leave the caret above the window, unless it is a smooth one that is still on its way. Where the caret is there
            // for no such reason, the page's own code has put the window back, and keeps it.
            const above = (caretRect(view)?.bottom ?? 0) <= 0
            if (above && !scrollsSmoothly(view, win)) return
            // Later, too, on a touch screen: the strip can still be measured where it was before the scroll, and the pages would be moved too far.
            if (above || win.matchMedia('(pointer: coarse)').matches) {
              lookLater(win)
            } else {
              uncover(editor, view, strip)
              // Once more when the pages have been laid out again (Backspace at the top of a page takes the line to the page before).
              win.requestAnimationFrame(() => uncover(editor, view, strip))
            }
          })
          return false
        },
      },
    })
  }
  watch(editor.tiptap)
  // A header or footer is typed in through a small editor of its own, made when it opens.
  editor.onActiveEditorChange(watch)
}
