// Shared helpers for the independent QA specs (not a spec itself).
import { launch, newPage, makeDoc, thaiParagraph, pageInvariant, browserName } from '../_shared/harness.mjs'
export { makeDoc, thaiParagraph, pageInvariant }

/**
 * Creates a QA runner. check(name, fn) records failures; knownDefect(name, fn) runs fn and, when it
 * throws, prints "KNOWN-DEFECT" (does not fail the run). If a known defect starts passing it prints FIXED.
 */
export async function createQa(title, pageOpts) {
  const browser = await launch()
  const { page, errors } = await newPage(browser, pageOpts)
  let failures = 0
  let known = 0
  const check = async (name, fn) => {
    try {
      await fn()
      console.log('  ok  -', name)
    } catch (e) {
      failures++
      console.log('  FAIL-', name, '\n      ', String(e.message).split('\n').join('\n       '))
    }
  }
  /** For checks that need Chromium only (page.pdf, the DevTools protocol): skipped, not failed, in Firefox and WebKit. */
  const chromiumCheck = async (name, fn) => {
    if (browserName !== 'chromium') return console.log(`  skip- ${name} (needs Chromium, running ${browserName})`)
    return check(name, fn)
  }
  const knownDefect = async (name, fn) => {
    try {
      await fn()
      console.log('  ok  - (KNOWN-DEFECT now passing, consider promoting) ' + name)
    } catch (e) {
      known++
      console.log('  KNOWN-DEFECT -', name, '\n      ', String(e.message).split('\n').join('\n       '))
    }
  }
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
  const mount = (doc, opts = {}) =>
    page.evaluate(
      ({ doc, opts }) => {
        window.ed?.destroy()
        window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...opts })
        window.ed.layoutNow()
      },
      { doc, opts },
    )
  const invariant = () => page.evaluate(pageInvariant)
  /** Describes where the DOM + PM caret is. */
  /** Like harness pageInvariant but the overflow tolerance scales with font size (glyph boxes overhang tight line boxes by ~0.06em). */
  const invariantTol = () =>
    page.evaluate(() => {
      const ed = window.ed
      const pm = document.querySelector('.ProseMirror')
      const px = (mm) => (mm * 96) / 25.4
      // The sheet height of the layout in use (A4 when the page has no library global).
      const sheetMm = window.DDT?.pageSizeMm?.(ed.getLayout()).height ?? 297
      const pitch = px(sheetMm) + 38
      const m = ed.getLayout().marginsMm
      const originTop = pm.getBoundingClientRect().top + px(m.top)
      const sp = [...pm.querySelectorAll('.ddt-pagebreak')]
      // What a break that is off looks like, so a failure that cannot be reproduced elsewhere says where it sits (type of break, row, text around it).
      const describe = (s) => {
        const wrap = s.closest('.ddt-pb-line') ?? s
        const tr = s.closest('tr:not(.ddt-pagebreak)')
        const table = s.closest('table')
        const rows = table ? [...table.querySelectorAll(':scope > tbody > tr:not(.ddt-pagebreak), :scope > tr:not(.ddt-pagebreak)')] : []
        const around = (n, take) => (n?.textContent ?? '').slice(take < 0 ? take : 0, take < 0 ? undefined : take).replace(/\s+/g, ' ')
        return {
          tag: s.tagName.toLowerCase() + (s.closest('.ddt-pb-line') ? ' (line)' : ''),
          height: s.style.height,
          page: Number(s.dataset.ddtPage) || null,
          inset: Number(s.dataset.ddtInset || 0),
          inCell: !!s.closest('td,th'),
          row: tr ? rows.indexOf(tr) : -1,
          rows: rows.length,
          rowPx: tr ? [Math.round(tr.getBoundingClientRect().top - originTop), Math.round(tr.getBoundingClientRect().height)] : null,
          top: Math.round((s.getBoundingClientRect().top - originTop) * 100) / 100,
          before: around(wrap.previousSibling, -24),
          after: around(wrap.nextSibling, 24),
        }
      }
      // a break inside a split table row ends below the page top, by the cell's padding and border
      const bad = sp
        .map((s, i) => ({ i, d: s.getBoundingClientRect().bottom - originTop - (Number(s.dataset.ddtPage) || i + 1) * pitch - Number(s.dataset.ddtInset || 0), s }))
        .filter((x) => Math.abs(x.d) > 1.5)
        .map(({ i, d, s }) => ({ i, d, ...describe(s) }))
      const contentH = px(sheetMm - m.top - m.bottom)
      let overflow = 0
      let worst = 0
      let worstLine = null
      const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.parentElement?.closest('.ddt-pagebreak, .ddt-pb-line')) continue
        const fs = parseFloat(getComputedStyle(n.parentElement).fontSize) || 16
        const lineH = ed.getLayout().lineHeight * fs
        const range = document.createRange()
        range.selectNodeContents(n)
        for (const r of range.getClientRects()) {
          if (r.height === 0) continue
          const y = r.bottom - originTop - Math.max(0, (r.height - lineH) / 2) // as in pageInvariant: tall-font glyph boxes
          const p = Math.floor(((r.top + r.bottom) / 2 - originTop) / pitch)
          const over = y - (p * pitch + contentH)
          if (over > worst) {
            worst = over
            let block = n.parentElement
            while (block.parentElement !== pm) block = block.parentElement
            worstLine = { block: [...pm.children].indexOf(block), page: p + 1, top: +(r.top - originTop - p * pitch).toFixed(1), height: +r.height.toFixed(1), content: +contentH.toFixed(1), fontPx: fs, text: n.textContent.slice(0, 30) }
          }
          if (over > 2 + 0.12 * fs) overflow++
        }
      }
      return { pages: ed.getPageCount(), spacers: sp.length, bad, overflow, worst, worstLine }
    })
  const caret = () =>
    page.evaluate(async () => {
      // ProseMirror syncs its selection on the async `selectionchange` event: wait a frame, then also derive the pos from the DOM.
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
      const sel = window.getSelection()
      const ed = window.ed
      const a = sel.anchorNode
      const el = a && (a.nodeType === 1 ? a : a.parentElement)
      const inSpacer = !!(el && el.closest && el.closest('.ddt-pagebreak, .ddt-pb-line'))
      const s = ed.tiptap.state.selection
      let domPos = null
      try {
        domPos = sel.anchorNode ? ed.tiptap.view.posAtDOM(sel.anchorNode, sel.anchorOffset) : null
      } catch {}
      let rect = null
      if (sel.rangeCount) {
        const r = sel.getRangeAt(0).cloneRange()
        r.collapse(true)
        const rs = r.getClientRects()
        rect = rs.length ? rs[0] : r.getBoundingClientRect()
      }
      return {
        inSpacer,
        from: domPos ?? s.from,
        pmFrom: s.from,
        to: s.to,
        empty: s.empty,
        textBefore: ed.tiptap.state.doc.textBetween(Math.max(0, s.from - 6), s.from, '\n', '•'),
        y: rect ? rect.top : null,
        x: rect ? rect.left : null,
        anchorTag: el ? el.tagName + '.' + el.className : null,
      }
    })
  /** Focuses the editor and waits out ProseMirror's 200 ms "browser reset the selection right after focus" heuristic. */
  const focusEditor = async () => {
    const had = await page.evaluate(() => document.activeElement === window.ed.tiptap.view.dom)
    if (!had) {
      await page.evaluate(() => window.ed.tiptap.view.focus())
      await page.waitForTimeout(260)
    }
  }
  const finish = async () => {
    await check('no console / page errors', async () => {
      if (errors.length) throw new Error(errors.slice(0, 5).join('\n'))
    })
    await browser.close()
    console.log(`\n[${title}] ${failures} failing, ${known} known-defect(s)`)
    process.exit(failures ? 1 : 0)
  }
  return { browser, page, errors, check, chromiumCheck, knownDefect, settle, mount, invariant, invariantTol, caret, focusEditor, finish }
}

const LATIN = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua '
export const latinDoc = (n = 20, reps = 12) => makeDoc(Array.from({ length: n }, (_, i) => `P${i} ` + LATIN.repeat(reps)))
export const longDoc = (n = 20, words = 80) => makeDoc(Array.from({ length: n }, (_, i) => thaiParagraph(i, words)))
