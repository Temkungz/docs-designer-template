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

const starter: DocumentJson = {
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

export default function Editor() {
  const handle = useRef<DocsDesignerHandle | null>(null)
  const [value, setValue] = useState<DocumentJson>(starter)
  const [pages, setPages] = useState(1)
  const [jsonText, setJsonText] = useState('') // what is typed in the box; empty = show the live value
  const [status, setStatus] = useState('')
  const shown = jsonText || JSON.stringify(value, null, 2)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        {/* In a real app this is where you POST the JSON to your backend. The ref gives the current document on demand. */}
        <button
          onClick={() => {
            const json = JSON.stringify(handle.current?.getValue())
            setStatus(`Saved ${json.length} characters of JSON (a real app would send it to the server here).`)
          }}
        >
          Save
        </button>
        <span data-testid="status" style={{ fontSize: 12 }}>{status}</span>
        <strong data-testid="pages" style={{ marginLeft: 'auto' }}>Pages: {pages}</strong>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 16, alignItems: 'start' }}>
        {/* `toolbar` and `ruler` are the library's own; the view / edit switch is in the toolbar. */}
        <Designer
          handleRef={handle}
          toolbar
          ruler
          value={value}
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
          // Same message as the main demo: a value or layout the editor could not use as it was given. A repaired document is
          // read back from the editor, so the box shows what the editor really uses (not what was typed).
          onInvalidData={(report) => {
            const done = report.code === 'rejected' ? 'Not loaded, the document is unchanged' : 'Loaded with problems'
            setStatus(done + ': ' + report.issues.map((issue) => issue.message + ' [' + issue.code + ']').join('; '))
            if (report.code !== 'rejected' && handle.current) {
              setValue(handle.current.getValue())
              setJsonText('')
            }
          }}
        />
        <div>
          <h2 style={{ fontSize: 14, margin: '0 0 6px' }}>Document JSON (live)</h2>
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
        </div>
      </div>
    </div>
  )
}
