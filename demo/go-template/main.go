// COPY-PASTE EXAMPLE (not part of the automated test-suite, not production-hardened).
// Smoke-tested once by hand with Go 1.24 + headless Chromium.
//
// What it shows: a Go html/template page that
//  1. loads the editor with ONE <script> tag (the standalone bundle, served from ./static),
//  2. puts the saved JSON into the `value` attribute of <docs-designer-template>,
//  3. posts the JSON back to /save when you press Save.
//
// The server never runs the editor: it only keeps a JSON string (here in memory; use your database).
//
// Run (from the repository root):  npm run demo:go     then open http://localhost:8081
// That command builds the bundle, copies it to demo/go-template/static/ and runs `go run .` in this folder.
// You need Go 1.21 or newer installed (go.mod says 1.21; tested with 1.24) (macOS: `brew install go`). Step by step: demo/README.md.
package main

import (
	"encoding/json"
	"html/template"
	"io"
	"log"
	"net/http"
	"sync"
)

const starter = `{"version":"doc@1","layout":{"size":"A4","marginsMm":{"top":25.4,"right":25.4,"bottom":25.4,"left":25.4},"lineHeight":1.3},"content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Hello from Go."}]}]}}`

// html/template escapes {{.DocJSON}} correctly inside an HTML attribute, so the JSON string can go there as-is.
var page = template.Must(template.New("page").Parse(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <link rel="icon" href="data:,">
  <title>docs-designer-template - Go example</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; }
    .note { margin: 0 0 12px; font-size: 13px; color: #444; }
    docs-designer-template { border: 1px solid #d5d8de; border-radius: 6px; overflow: clip; }
  </style>
</head>
<body>
  <p class="note">
    This example shows the Go side: the stored JSON goes into the <code>value</code> attribute, and Save posts it back to /save.
    The editor itself runs in the browser; Go only keeps a JSON string. Toolbar and rulers are the library's own (<code>toolbar ruler</code>).
  </p>
  <button id="save">Save</button> <span id="status"></span>

  <docs-designer-template id="editor" toolbar ruler value="{{.DocJSON}}"></docs-designer-template>

  <script src="/static/docs-designer-template.global.js"></script>
  <script>
    document.getElementById('save').addEventListener('click', async () => {
      const json = JSON.stringify(document.getElementById('editor').getValue())
      const res = await fetch('/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json })
      document.getElementById('status').textContent = res.ok ? 'Saved' : 'Failed'
    })
  </script>
</body>
</html>
`))

func main() {
	var mu sync.Mutex
	stored := starter // replace with a database read/write

	http.Handle("/static/", http.StripPrefix("/static/", http.FileServer(http.Dir("static"))))

	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		mu.Lock()
		doc := stored
		mu.Unlock()
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if err := page.Execute(w, map[string]string{"DocJSON": doc}); err != nil {
			log.Println(err)
		}
	})

	http.HandleFunc("/save", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 10<<20))
		if err != nil || !json.Valid(body) {
			http.Error(w, "invalid JSON", http.StatusBadRequest)
			return
		}
		mu.Lock()
		stored = string(body) // store the string as-is
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	})

	log.Println("http://localhost:8081")
	log.Fatal(http.ListenAndServe(":8081", nil))
}
