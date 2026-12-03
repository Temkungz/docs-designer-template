import Editor from './Editor'

// Server component: it only renders the client component below. The editor itself needs the browser.
export default function Page() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16 }}>
      <h1 style={{ fontSize: 18, margin: '0 0 12px' }}>docs-designer-template &mdash; Next.js (app router)</h1>
      <Editor />
    </main>
  )
}
