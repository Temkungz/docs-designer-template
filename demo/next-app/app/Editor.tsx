'use client'

import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import type { DocsDesignerHandle, DocumentJson } from 'docs-designer-template/react'

// `ssr: false` must live in a client component. `next/dynamic` does not forward `ref`, so the handle is
// passed as a normal prop (`handleRef`) to DesignerClient, which puts it on <DocsDesigner ref>.
const Designer = dynamic(() => import('./DesignerClient'), {
  ssr: false,
  loading: () => <p>Loading editor...</p>,
})

// Tiptap command names (toggleBold, ...) are added to the chain type by Tiptap extension packages.
// A small typed-loosely helper keeps the demo independent of that.
type Chain = Record<string, (...args: unknown[]) => Chain> & { run(): boolean }

const empty: DocumentJson = {
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 }, lineHeight: 1.3 },
  content: {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Hello from Next.js' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Type here. The page breaks follow A4, like Word.' }] },
    ],
  },
}

const margin = (mm: number) => ({ marginsMm: { top: mm, right: mm, bottom: mm, left: mm } })

export default function Editor() {
  const handle = useRef<DocsDesignerHandle | null>(null)
  const [value, setValue] = useState<DocumentJson>(empty)
  const [pages, setPages] = useState(1)
  const [editable, setEditable] = useState(true)
  const [jsonText, setJsonText] = useState('')
  const [status, setStatus] = useState('')

  const chain = (): Chain | undefined => handle.current?.tiptap?.chain().focus() as unknown as Chain | undefined
  const run = (name: string, ...args: unknown[]) => chain()?.[name]?.(...args).run()
  const has = (name: string) => typeof (handle.current?.tiptap?.commands as unknown as Record<string, unknown> | undefined)?.[name] === 'function'
  const shown = jsonText || JSON.stringify(value, null, 2)

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12, alignItems: 'center' }} onMouseDown={(e) => (e.target as HTMLElement).closest('button') && e.preventDefault()}>
        <button onClick={() => run('toggleBold')}><b>B</b></button>
        <button onClick={() => run('toggleItalic')}><i>I</i></button>
        <button onClick={() => run('toggleUnderline')}><u>U</u></button>
        {has('setTextAlign') &&
          (['left', 'center', 'right', 'justify'] as const).map((a) => (
            <button key={a} onClick={() => run('setTextAlign', a)}>{a}</button>
          ))}
        <button onClick={() => run('toggleBulletList')}>&bull; List</button>
        <button onClick={() => run('toggleOrderedList')}>1. List</button>
        <button onClick={() => run('insertTable', { rows: 3, cols: 3, withHeaderRow: true })}>Table 3x3</button>
        <button onClick={() => run('undo')}>Undo</button>
        <button onClick={() => run('redo')}>Redo</button>
        <button onClick={() => handle.current?.setLayout(margin(25.4))}>Margins: normal</button>
        <button onClick={() => handle.current?.setLayout(margin(12.7))}>narrow</button>
        <button onClick={() => handle.current?.setLayout(margin(50.8))}>wide</button>
        <select defaultValue="1.3" onChange={(e) => handle.current?.setLayout({ lineHeight: Number(e.target.value) })} aria-label="Line spacing">
          {[1, 1.15, 1.3, 1.5, 2].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <button onClick={() => setEditable((v) => !v)} data-testid="mode">Mode: {editable ? 'edit' : 'view'}</button>
        <strong data-testid="pages" style={{ marginLeft: 'auto' }}>Pages: {pages}</strong>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 16, alignItems: 'start' }}>
        <Designer
          handleRef={handle}
          value={value}
          editable={editable}
          onChange={(v) => {
            setValue(v)
            setJsonText('')
          }}
          // Layout changes (margins, spacing) raise onLayoutChange, not onChange: keep the stored value in step.
          onLayoutChange={(layout) => {
            setValue((v) => ({ ...v, layout }))
            setJsonText('')
          }}
          onPagesChange={setPages}
        />
        <div>
          <h2 style={{ fontSize: 14, margin: '0 0 6px' }}>Save JSON (live)</h2>
          <textarea
            data-testid="json"
            value={shown}
            onChange={(e) => setJsonText(e.target.value)}
            spellCheck={false}
            style={{ width: '100%', height: 260, boxSizing: 'border-box', font: '12px/1.4 ui-monospace, monospace' }}
          />
          <button
            onClick={() => {
              try {
                setValue(JSON.parse(shown) as DocumentJson)
                setJsonText('')
                setStatus('Loaded.')
              } catch (err) {
                setStatus('Not valid JSON: ' + (err as Error).message)
              }
            }}
          >
            Load JSON
          </button>
          <p style={{ fontSize: 12 }}>{status}</p>
        </div>
      </div>
    </div>
  )
}

