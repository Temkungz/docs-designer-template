// @vitest-environment node
import { describe, expect, it } from 'vitest'

describe('element in a server (no DOM)', () => {
  it('importing ./element does not throw and does not need window/HTMLElement', async () => {
    expect(typeof window).toBe('undefined')
    expect(typeof HTMLElement).toBe('undefined')
    const mod = await import('../../src/element/index.js')
    expect(typeof mod.DocsDesignerTemplateElement).toBe('function')
    expect(mod.defineDocsDesignerTemplate()).toBeUndefined()
  })

  it('importing ./react does not throw', async () => {
    const mod = await import('../../src/react/index.js')
    expect(mod.DocsDesigner).toBeTruthy()
  })

  it('renders the React component to a string without touching window', async () => {
    const { renderToString } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { DocsDesigner } = await import('../../src/react/index.js')
    const html = renderToString(createElement(DocsDesigner, { className: 'x', style: { height: 100 } }))
    expect(html).toContain('<div')
    expect(html).toContain('class="x"')
  })
})
