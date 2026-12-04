// QA: things that only show up at scale.
//   1. dragging a ruler margin handle over a 20+ page document stays responsive and leaves a valid layout
//   2. creating and destroying the editor 100 times leaks neither heap memory nor DOM nodes nor injected style tags
// Run: node tests/browser/qa/scale.spec.mjs   (the memory check needs Chromium: it reads the heap through the DevTools protocol)
import assert from 'node:assert/strict'
import { browserName } from '../_shared/harness.mjs'
import { createQa, longDoc } from './_qa.mjs'

const q = await createQa('scale')
const { page, check, settle, invariantTol: invariant } = q

await check('dragging a margin handle over a 20+ page document stays responsive and keeps every page break valid', async () => {
  await page.evaluate((doc) => {
    window.ed?.destroy()
    const bar = document.createElement('div')
    bar.id = 'ruler'
    bar.style.cssText = 'position:relative;z-index:5'
    document.body.prepend(bar)
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
    window.ed.layoutNow()
    window.layoutEvents = 0
    window.ruler = DDT.createRuler({
      element: bar,
      orientation: 'horizontal',
      layout: window.ed.getLayout(),
      onMarginsChange: (margins, final) => {
        window.ed.setLayout({ marginsMm: margins })
        window.ruler.setLayout(window.ed.getLayout())
        if (final) window.layoutEvents++
      },
    })
  }, longDoc(60, 80))
  await settle()
  const before = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(before >= 20, `the test document must have 20 pages or more, it has ${before}`)

  const handle = page.locator('.ddt-ruler--horizontal [data-edge="left"]')
  const box = await handle.boundingBox()
  assert.ok(box, 'the left handle is on screen')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const slowest = { ms: 0 }
  const timed = async (fn) => {
    const t = Date.now()
    await fn()
    slowest.ms = Math.max(slowest.ms, Date.now() - t)
  }
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 24; i++) await timed(() => page.mouse.move(x + i * 5, y)) // 120 px to the right, 24 live updates
  for (let i = 1; i <= 12; i++) await timed(() => page.mouse.move(x + 120 - i * 15, y)) // and back past the start
  await timed(() => page.mouse.up())
  await settle()

  assert.ok(slowest.ms < 3000, `one drag step blocked the page for ${slowest.ms} ms (limit 3000 ms)`)
  const after = await page.evaluate(() => ({ pages: window.ed.getPageCount(), margins: window.ed.getLayout().marginsMm, finals: window.layoutEvents }))
  assert.ok(after.finals >= 1, 'the drag ended with a final margin event')
  assert.notEqual(after.margins.left, 20, 'the left margin changed')
  assert.ok(after.pages >= 20, `still ${after.pages} pages`)
  const inv = await invariant()
  assert.deepEqual(inv.bad, [], 'page breaks after the drag: ' + JSON.stringify(inv.bad.slice(0, 3)))
  assert.equal(inv.overflow, 0, 'no text runs past a page bottom after the drag')
  assert.equal(inv.spacers, inv.pages - 1, `spacers ${inv.spacers} for ${inv.pages} pages`)
  console.log(`      (${before} pages, slowest drag step ${slowest.ms} ms, left margin now ${after.margins.left} mm)`)
  await page.evaluate(() => {
    window.ruler?.destroy()
    window.ed.destroy()
    document.getElementById('ruler')?.remove()
  })
})

if (browserName !== 'chromium') {
  console.log(`  skip- memory check (needs Chromium, running ${browserName})`)
} else {
  await check('creating and destroying the editor 100 times leaves no heap growth, DOM nodes or style tags behind', async () => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    const heapMb = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      await cdp.send('HeapProfiler.collectGarbage')
      const { metrics } = await cdp.send('Performance.getMetrics')
      return metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1024 / 1024
    }
    const cycle = (n) =>
      page.evaluate(
        ({ doc, n }) => {
          for (let i = 0; i < n; i++) {
            const host = document.createElement('div')
            document.body.append(host)
            const ed = DDT.createDocumentEditor({ element: host, value: doc })
            ed.layoutNow()
            ed.destroy()
            host.remove()
          }
        },
        { doc: longDoc(3, 40), n },
      )
    const dom = () => page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, styles: document.querySelectorAll('style').length }))

    await cycle(10) // warm up: one-off caches, injected styles, JIT
    await page.evaluate(() => (document.getElementById('app').innerHTML = ''))
    const base = { heap: await heapMb(), dom: await dom() }
    await cycle(100)
    const end = { heap: await heapMb(), dom: await dom() }
    const grew = end.heap - base.heap
    console.log(`      heap ${base.heap.toFixed(1)} -> ${end.heap.toFixed(1)} MB (${grew >= 0 ? '+' : ''}${grew.toFixed(2)}), DOM nodes ${base.dom.nodes} -> ${end.dom.nodes}, style tags ${base.dom.styles} -> ${end.dom.styles}`)
    assert.equal(end.dom.nodes, base.dom.nodes, 'DOM nodes left behind after 100 create/destroy cycles')
    assert.equal(end.dom.styles, base.dom.styles, 'style tags left behind after 100 create/destroy cycles')
    assert.ok(grew < 8, `heap grew by ${grew.toFixed(2)} MB over 100 cycles (limit 8 MB, about 80 kB per cycle)`)
  })
}

await q.finish()
