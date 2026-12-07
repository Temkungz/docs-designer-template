# M7 - Indent markers on the ruler, and shortcuts for every system (version 0.4.0)

> Status: done. `npm run lint`, `npm run typecheck`, `npm test`, the package check and the browser specs pass in Chromium. Firefox and WebKit are covered by the CI matrix and are not run in this note.

## 1. Goal

Two questions from the owner after 0.3.0:

1. Word puts the paragraph indent on the ruler. Should ours?
2. Do the keyboard shortcuts work on every system, are they needed, and can a developer add their own?

## 2. What was added

| Part | What | Where |
| --- | --- | --- |
| Indent markers | Word's three markers (first line, hanging, left indent) on the top ruler; the paragraph changes when a marker is let go (one undo step) | `src/ruler/create-ruler.ts`, `src/styles/ruler.css` (+ `css.ts`) |
| Indent math | `resolveIndentMove()` and friends: what each marker moves, snapping, limits | `src/spec/ruler.ts` |
| Editor API | `getParagraphIndent()` / `setParagraphIndent()` | `src/core/editor.ts`, element, React ref |
| Wiring | `createIndentRuler()` joins a ruler and an editor; the element and React both use it | `src/element/indent-ruler.ts` |
| Shortcut list | `DEFAULT_SHORTCUTS`, `shortcutLabel()`, `formatShortcut()`, `detectShortcutPlatform()` | `src/spec/shortcuts.ts` |
| Tooltips | strikethrough, alignment and the text style menu show their keys, written for the system | `src/toolbar/create-toolbar.ts` |
| Demo | detects the system and shows the shortcut table for it | `demo/html/index.html` |
| Tests | real key presses (3 passes), real mouse drags, unit tests | `tests/browser/shortcuts.spec.mjs`, `tests/browser/ruler-indent.spec.mjs`, `tests/unit/*` |

## 3. Decisions

- Indent on the ruler: all three markers, because the goal is Word's behaviour. There is no right indent marker (the model has no right indent). Live drag only moves the markers; the document changes once, on release, so one drag is one undo step.
- The markers are on by default for the element and React (`ruler-indent="false"` leaves them out) and off for a bare `createRuler` (it has no paragraph to edit).
- With several paragraphs selected the markers show the first one, and moving a marker sets the same indent on all of them.
- Shortcuts: the library keeps the standard Word-like keys; a developer adds or replaces keys with the `extensions` option (a later extension wins, tested). A "switch one built-in shortcut off" option is not built (it would be a new feature).
- Spell check stays a whole-document switch, off by default. The browser checks every page because there is one editor; nothing needed to change.
- `Mod` is read from `navigator.platform` with the same pattern ProseMirror uses, so the label and the key that works cannot disagree.

## 4. Problems found

- Select-all followed by the list / block quote key (or button) turns the block on but a second press does not turn it off. It is Tiptap's list command with ProseMirror's whole-document selection. Not fixed here: listed as a known defect and shown as KNOWN-DEFECT in the shortcut spec.
- A page cannot take every key: a browser keeps some combinations for itself. The tests press keys inside the page and cannot see that.
- A browser forced to report another platform keeps its own native keys (Chromium on Linux bolds on Ctrl+B by itself), so the "other system's key does nothing" check only runs on the real system.
