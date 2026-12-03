# M1 - Extensions, loading/saving documents and fixtures (a beginner's notebook)

## What was done
1. Wrote the first **Tiptap extensions** of the library: paragraph alignment, font size (pt), color/font family, tabs + indents, and a **paragraph id (`paraId`)**.
2. Wrote two kinds of **"unknown" nodes**, so that content the library does not understand is **not lost** when a document is loaded and saved again.
3. Wrote the pure (DOM free) load/save logic in `src/spec/document-io.ts`: `toEditorContent`, `fromEditorContent`, `normalizeDocument`, `validateDocument`.
4. Generated **fixtures** (10 sample documents, mostly in Thai script) with a script that gives identical output every time.
5. Wrote unit tests that run a real Tiptap editor on jsdom.

## Terms to know first
- **ProseMirror** = the text-editing engine underneath **Tiptap** (Tiptap is an easier shell around it). A document is stored as a "tree" of nodes.
- **Schema** = the rules of that tree: which node types exist and which may contain which (for example a `bulletList` may only contain `listItem`). If a JSON document does not match the schema, the editor cannot load it, or it drops the invalid parts.
- **Node and mark**
  - A **node** is a "block" of the document: a paragraph, heading, table or image (`paragraph`, `heading`, `table`).
  - A **mark** is "decoration wrapped around text": bold, italic, underline, color, size. It has no life of its own and must be attached to text.
- **Attribute (attrs)** = extra data of a node or mark, for example a `heading` has `level: 2`, or a paragraph has `textAlign: 'center'`.
- **Extension** = a piece you plug into the editor to add nodes, marks, attributes, commands or shortcuts. All of Tiptap is assembled from extensions; our `createExtensions()` is just an ordered list of extensions.
- **Command** = a function that tells the editor to do something, for example `editor.commands.setTextAlign('center')`.

## Files added, and why
| File | What it does |
| --- | --- |
| `src/core/extensions/paragraphAlignment.ts` | The `textAlign` attribute (left/center/right/justify) on paragraphs and headings. The default `left` is **not written to the JSON**, so documents stay small and easy to compare. `justify` also applies `text-justify: inter-character`, because Thai has no spaces between words and plain `justify` could only stretch the gaps between phrases. |
| `src/core/extensions/fontSize.ts` | Font size in **pt**, stored as an attribute of the `textStyle` mark (`{ type:'textStyle', attrs:{ fontSize: 18 } }`). No size means "use the document default". Accepts `18`, `"14pt"`, `"16px"` (px is converted to pt). Invalid values return `false`. |
| `src/core/extensions/textStyle.ts` | Color (`color`) and font family (`fontFamily`) on `textStyle` too. Values are **validated** before they are accepted, so nobody can store something like `red; background:url(...)` and have it injected into the CSS at render time. Bold/italic/strike come from StarterKit and underline comes from `Underline`. |
| `src/core/extensions/tabStops.ts` | (1) The `tabStop` node: an inline atom node 2em wide (not several spaces, because browsers collapse spaces and every layout mode would disagree). (2) Paragraph indents `indentLeftMm` and `indentFirstLineMm` (negative = hanging indent), in millimetres to match the margin and ruler units. The `increaseIndent` / `decreaseIndent` commands move in steps of 12.7 mm (half an inch, like Word). |
| `src/core/extensions/paraId.ts` | Gives every paragraph/heading a `paraId`, see "Paragraph ids" below. |
| `src/core/extensions/unknown.ts` | `unknownBlock` / `unknownInline`, see "Unknown content" below. |
| `src/core/extensions/index.ts` | `createExtensions({ extra })` puts everything together: StarterKit (history on, codeBlock off), Underline, TextStyle, Table (not resizable) + Row/Cell/Header, our extensions, the two unknown nodes, then the user's `extra`. |
| `src/spec/document-io.ts` | Pure load/save logic that imports neither Tiptap nor the DOM, so it also runs in Node or on a backend. |
| `scripts/make-fixtures.mjs`, `tests/fixtures/*.json`, `tests/fixtures/index.ts` | Sample documents. |
| `tests/unit/*.test.ts` | Tests. |

## Key ideas

### 1) Unknown content (passthrough)
Problem: an old document, or one from another system, may contain nodes the library does not know (for example `customWidget`). If it is handed straight to the editor, the editor **silently drops them**, and when the user presses save the data is gone for good.

The fix:
```
stored JSON --toEditorContent--> JSON the schema understands --(editor)--> JSON --fromEditorContent--> stored JSON
```
- `toEditorContent` finds a node that is not in `KNOWN_NODE_TYPES` and wraps the whole thing in an `unknownBlock` (block level) or `unknownInline` (inside a paragraph), keeping the original JSON in `attrs.raw`.
- On screen it is a dashed grey "chip" showing the type name (`data-unknown-type`). It is an atom: it can be clicked and deleted as a whole but not edited inside.
- `fromEditorContent` unpacks `raw` and returns it **character for character as it was**.
- Special case: if an unknown node sits where the schema fixes the child type (for example inside a `bulletList`, which accepts only `listItem`), the **whole container** is wrapped instead of breaking the document.
- Deliberate limits: unknown **marks** are dropped but the text is kept (if the whole text were wrapped in a chip, the user could not edit it), and unknown attributes on known nodes are not kept (the schema has nowhere to store them).
- `KNOWN_NODE_TYPES` / `KNOWN_MARK_TYPES` must always match the real schema. A test builds the real schema with `getSchema(createExtensions())` and compares; if somebody adds an extension and forgets the list, the test fails.

### 2) `normalizeDocument` / `validateDocument`
- `normalizeDocument(input)` = "make it usable". It accepts anything (`null`, a string, half-formed JSON) and always returns a valid `doc@1`. It never throws and never mutates the input: it fills in `version`, fills/clamps `layout` with `normalizeLayout`, turns a `content` that is not an object into an empty document (one empty paragraph), drops structurally broken nodes (no `type`, `text` that is not a string, ...) but **keeps unknown nodes**, and wraps raw Tiptap JSON (`{type:'doc',...}`) into `doc@1`.
- `validateDocument(input)` = "check and report". It returns `{ ok, errors }`, where each error says where, for example `content.content[3].text: a text node needs a string`. A backend can use it before saving.
- Why two functions: a strict app calls validate and rejects, a forgiving app calls normalize and carries on.

### 3) Deterministic paragraph ids (`paraId`)
What it is for: recognising "this is the same paragraph" across edits and versions (highlighting what changed, attaching comments).

Rules (a single function, `planParaIds`, is used for both JSON and the editor):
1. A paragraph that already has a unique id keeps it.
2. A paragraph with no id, or an id equal to an earlier paragraph's, gets a new one.
3. The new id is a hash of `position | text` (two FNV-1a hashes -> `p` + 16 hex digits), with a counter added on collision. So **loading the same JSON any number of times gives the same ids** (deterministic). A `randomUUID()` would change on every save and a version history would show "every paragraph is new" every time.
4. While editing (Enter splits a paragraph, paste), a ProseMirror plugin using `appendTransaction` runs after every change: a newly split paragraph (`keepOnSplit: false`, so the id is not copied) or an id duplicated by a paste gets a new **unique** id. The first paragraph that has an id owns it. Ids created while editing mix in an editor counter, so the id of a deleted paragraph is never reused for another one.
5. The id-fixing transaction sets `addToHistory: false`, so Undo does not step back through the "numbering" as a separate step.

### 4) Fixtures / golden files
A **fixture** is sample data reused by tests. A **golden file** is a stored "correct" result that output is compared with.
- `node scripts/make-fixtures.mjs` writes the 10 files in `tests/fixtures/*.json`. There is no current time and no randomness, so the result is identical every time; running it again must leave `git diff` empty.
- `node scripts/make-fixtures.mjs --check` verifies that the files on disk match the script (a test calls it, to stop anyone editing the JSON by hand).
- The 10 files: `short` (1 page), `long-thai` (several pages), `mixed-font-sizes`, `tabs-indents`, `table`, `lists`, `headings`, `unknown-nodes` (node names such as `widgetBadge` may appear only here, not in `src/`), `long-paragraph` (one paragraph longer than a page), `empty`.
- Non-ASCII text is written as `\uXXXX` escapes, so the repository stays ASCII-only.
- They are reused in later milestones: pagination tests (page counts) and render/print tests in a browser.

## Problems met on the way (kept as lessons)
- **`<span data-tab-stop>` became a mark instead of a node when pasted.** The `textStyle` mark declares that it accepts every `<span style="...">`, and ProseMirror tries mark rules before node rules, so it stole our span. Fixed with `priority: 60` on the parse rules of `tabStop` and `unknownInline`.
- **`getJSON()` right after creating an editor had no ids.** Tiptap's `create` event fires asynchronously (`setTimeout`), so ids are filled in beforehand: in `onBeforeCreate` for JSON content and in `onCreate` for HTML content.

## How to check it yourself
```bash
npm run lint && npm run typecheck && npm test      # everything must pass

# Only the M1 parts
npx vitest run tests/unit/extensions.test.ts       # commands / extensions in a real editor
npx vitest run tests/unit/paraId.test.ts           # paragraph ids
npx vitest run tests/unit/document-io.test.ts      # load / save / normalize / validate
npx vitest run tests/unit/document-io-editor.test.ts  # all 10 fixtures through a real editor + schema matches KNOWN_*
npx vitest run tests/unit/fixtures.test.ts

# Fixtures must be deterministic
node scripts/make-fixtures.mjs && git diff --stat tests/fixtures   # nothing may change
node scripts/make-fixtures.mjs --check
```

To experiment (in a Node REPL or a temporary test file): create `new Editor({ extensions: createExtensions(), content })`, then call `editor.commands.setTextAlign('center')`, `editor.commands.setFontSize(18)` and look at `editor.getJSON()`.
