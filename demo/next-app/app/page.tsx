import Editor from './Editor'

// Server component: it only renders the client component below. The editor itself needs the browser.
export default function Page() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16 }}>
      <h1 style={{ fontSize: 18, margin: '0 0 4px' }}>docs-designer-template &mdash; Next.js (app router)</h1>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: '#444' }}>
        This demo shows how to use the library in Next.js: the React component loaded in the browser only, a controlled <code>value</code>, and
        saving the JSON through a ref. The toolbar and rulers are the library&apos;s own. The full feature demo is <code>demo/html/index.html</code>.
      </p>
      <Editor />
    </main>
  )
}
