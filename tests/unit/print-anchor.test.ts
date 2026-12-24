// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { anchorPrintBoxes } from '../../src/core/print-copy.js'

// Firefox: which box holds the header, footer and number of a sheet. Where it stands is checked in a real layout by header-footer-print.spec.mjs.
const paperOf = (html: string): HTMLElement => {
  document.body.innerHTML = `<div class="ddt-paper"><div class="ddt-host"><div class="ProseMirror">${html}</div></div></div>`
  return document.querySelector<HTMLElement>('.ddt-paper')!
}

describe('anchorPrintBoxes', () => {
  it('marks every opener that carries a header, a footer or a number, and no other', () => {
    const paper = paperOf(
      '<div class="ddt-pagebreak" id="a" data-ddt-pn="2 / 3"></div>' +
        '<div class="ddt-pagebreak" id="b"><div class="ddt-hf-box ddt-hf-printed"></div></div>' +
        '<div class="ddt-pagebreak" id="c"></div>' +
        '<table><tbody><tr class="ddt-pagebreak" id="row"><td id="cell" data-ddt-pn="3 / 3"></td></tr></tbody></table>',
    )
    anchorPrintBoxes(paper)
    expect([...paper.querySelectorAll('[data-ddt-open]')].map((el) => el.id)).toEqual(['a', 'b', 'cell'])
    expect(document.getElementById('a')!.style.getPropertyValue('--ddt-open-w')).toBe('calc(100% + 0px)')
  })

  it('works on the print copy when there is one, and leaves its style as it was', () => {
    const paper = paperOf('<div class="ddt-pagebreak" id="real" data-ddt-pn="2 / 2"></div>')
    paper.insertAdjacentHTML('beforeend', '<div class="ddt-host ddt-pcdoc"><div class="ProseMirror"><div class="ddt-pagebreak" id="copy" data-ddt-pn="2 / 2"></div></div></div>')
    anchorPrintBoxes(paper)
    expect([...paper.querySelectorAll('[data-ddt-open]')].map((el) => el.id)).toEqual(['copy'])
    expect(paper.querySelector<HTMLElement>('.ddt-pcdoc')!.style.cssText).toBe('')
  })
})
