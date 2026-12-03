# M3 - Ruler (a ruler for adjusting the page margins)

> Status: done and tested in a real browser.
> You do not need to know Tiptap or to have built a ruler before to read this.

## 1. Goal of this milestone

A Word-like "ruler" that works with every frontend (plain HTML, React, Vue, Next.js, ...):

- A horizontal ruler as wide as an A4 page and a vertical ruler as tall as an A4 page.
- Ticks and numbers (in cm or inches).
- The margin zones are shaded.
- "Handles" on the left/right (horizontal) and top/bottom (vertical) that can be dragged to change the margins.
- Keyboard support (accessibility); pressing Escape while dragging cancels.
- A margin can never be below 5 mm or above 60 mm, and at least 20 mm of content area always remains (the two margins can never collide).

## 2. Files added

| File | Job |
| --- | --- |
| `src/spec/ruler.ts` | **Pure math** (no DOM): unit conversion, snap, clamp, tick generation, handle positions, converting a drag distance from px to mm |
| `src/ruler/create-ruler.ts` | The vanilla DOM component: `createRuler(options)` |
| `src/ruler/types.ts` | Types of the options and of `Ruler` |
| `src/ruler/css.ts` | The CSS string (`rulerCss`) and a function that injects `<style data-ddt-ruler>` once per document |
| `src/ruler/index.ts` | Export point of the ruler layer |
| `src/styles/ruler.css` | The source CSS (themable with CSS custom properties) |
| `tests/unit/ruler-math.test.ts` | Unit tests of the math |
| `tests/unit/ruler-dom.test.ts` | DOM tests with jsdom (structure, keyboard, simulated drag) |
| `tests/unit/ruler-css.test.ts` | Checks that `css.ts` and `ruler.css` match |
| `tests/browser/ruler/` | An HTML page + a Playwright script that drags the mouse for real in Chromium |

## 3. Key ideas (read this first)

### 3.1 How px and mm differ

- **mm (millimetres)** is the real size of an A4 sheet = 210 x 297 mm. It is stored in the document JSON and does not depend on the screen.
- **px (CSS pixel)** is the unit on a browser screen.

Browsers define **1 inch = 96 px** (this is "96 dpi") and 1 inch = 25.4 mm, so

```
1 mm = 96 / 25.4 = 3.7795... px      (this value is PX_PER_MM in src/spec/units.ts)
A4 width 210 mm = 793.7 px,  height 297 mm = 1122.5 px
```

So we **always store mm** and convert to px only when drawing or when reading the mouse.
Storing px would make the document drift when the user zooms or changes screens.

### 3.2 Zoom

At 200% zoom the ruler is drawn twice as large, so dragging 40 px is only 40 / (3.78 x 2) = 5.3 mm.
The formula: `mm = px / (PX_PER_MM x zoom)` (the function `dragDeltaPxToMm`).

### 3.3 Snapping (pulling to round numbers)

While dragging, the raw value from the mouse is a long decimal such as 30.58 mm. It is rounded to a "round" step:

- Normally it snaps to **1 mm** (30.58 -> 31).
- Holding **Alt** while dragging = snaps to **0.5 mm** (finer).

The order matters: **snap first, then clamp** (force into the allowed range), so the result can never break the limit even when the limit is not a round number.

### 3.4 Why the two margins can never collide

The maximum of one margin is `min(60, page width - opposite margin - 20)` (the function `maxMarginMm`), so the "content area" is never narrower/shorter than 20 mm.
On A4 a 60 + 60 margin still leaves 90 mm, so a collision cannot happen anyway, but the rule protects other paper sizes in the future.

### 3.5 Why the "pure math" is separated from the DOM

- **Easy and fast to test**: the functions take numbers and return numbers, so they are tested in Node without a browser (50 tests run in under a second).
- **Reusable**: a React wrapper or a canvas based ruler could reuse the same formulas.
- **Easy debugging**: a wrong number means the formula is wrong; a stuck handle means the DOM code is wrong.
- **It follows the layer rule of the project**: `spec` must not use the DOM (ESLint enforces it) and `ruler` may only import `spec`.

### 3.6 Pointer events and setPointerCapture (why the handle does not get stuck)

A classic problem: the user presses a handle, drags the mouse outside the ruler (or outside the window) and releases it there.
If we wait for `pointerup` on the handle we never receive it and the handle stays "glued to the mouse".

The solution used:

1. **Pointer Events** (`pointerdown/move/up/cancel`) cover mouse, pen and touch in one set.
2. On `pointerdown`, call **`setPointerCapture(pointerId)`**; the browser then delivers that pointer's events to the handle wherever the mouse is.
3. Also listen to `pointermove/up/cancel` on `window` (in case capture is unavailable) and use `lostpointercapture` as the last safety net.
4. There is one single end point, `endDrag()`, which removes every listener and clears the drag state. Calling it repeatedly is safe.
5. CSS `touch-action: none` on the handle stops a finger on a phone from scrolling the page instead of dragging.

### 3.7 Scrolling while dragging

In a 20-page document the user may scroll with the mouse wheel during a drag. If we measured distance from screen coordinates (`clientY`) directly, the ruler would scroll away while the distance stayed the same, giving a wrong value.
So the mouse position is measured **relative to the ruler's edge** (`getBoundingClientRect()` on every move), which keeps scrolling during a drag correct (a browser test covers it).

### 3.8 The callback `onMarginsChange(margins, final)`

| Situation | What is called |
| --- | --- |
| While dragging | `(margins, false)` continuously (only when the value really changes) |
| Mouse released | `(margins, true)` **exactly once** |
| Arrow keys / Home / End | `(margins, true)` immediately |
| Escape while dragging (after values were already reported) | restores the old value and sends `(old value, true)` once, so a host that previews live can go back |
| Clicking a handle without moving | nothing is called |

Recommended for users of the library: on `final=false` update the live preview, on `final=true` save to history/undo and to the JSON.

## 4. Usage

```ts
import { createRuler } from 'docs-designer-template'

const ruler = createRuler({
  element: document.getElementById('ruler')!, // the container the ruler is put into
  orientation: 'both',                         // 'horizontal' | 'vertical' | 'both'
  layout,                                      // PageLayout ({ size, marginsMm, lineHeight })
  zoom: 1,
  unit: 'cm',                                  // or 'in'
  onMarginsChange(margins, final) {
    editor.setMargins(margins)                 // example
  },
})

ruler.setLayout(newLayout) // when the layout changed elsewhere
ruler.setZoom(1.5)
ruler.setUnit('in')
ruler.destroy()            // when done (removes the DOM and the listeners)
```

The CSS is injected automatically once per document (`<style data-ddt-ruler>`), so there is no CSS file to import.
To control it yourself, pass `injectStyles: false` and load `rulerCss` (exported by the library) or copy `src/styles/ruler.css`.
Colors can be changed with CSS variables such as `--ddt-ruler-handle`, `--ddt-ruler-zone-bg`, `--ddt-ruler-thickness`.

Why a TS string instead of a `.css` file in the build: tsup would need an extra loader and the user would need a bundler that accepts CSS.
A string inside the JavaScript works everywhere immediately (if the two files disagree, `ruler-css.test.ts` fails).

### Keyboard (handles have `role="slider"`, `tabindex="0"`)

| Key | Effect |
| --- | --- |
| Left / Right (horizontal) or Up / Down (vertical) | moves the handle 1 mm in the direction you see |
| Shift + arrow | moves 5 mm |
| Home / End | jumps to the lowest / highest allowed value |
| Escape (while dragging) | cancels the drag |

Note: when the right/bottom handle moves "right/down" the margin value **decreases** (it is measured from the opposite edge).
`aria-valuenow` is always the margin in mm.

## 5. Steps taken (in order)

1. **Study the behavior to reproduce**: the clamp/snap/tick/px-to-mm ideas were written down first.
2. **Write the pure math in `src/spec/ruler.ts`**, reusing the existing `clampMarginMm` from `layout.ts` instead of rewriting it.
3. **Write unit tests of the formulas** (edge cases: margins 5/60, colliding margins, snap, px <-> mm round trip, NaN).
4. **Write the DOM component** `createRuler` (ticks, shaded zones, handles, pointer capture, keyboard, Escape).
5. **Write the CSS** with custom properties, no external fonts, plus a way to inject it from a string.
6. **Test the DOM with jsdom** (structure, keyboard, simulated pointers).
7. **Real browser tests** with Playwright + Chromium: bundle with esbuild, drag the real mouse, press real keys, take screenshots.
8. **Expose it to users of the library**: add `export * from './ruler/index.js'` in `src/index.ts` as the last step, after everything passes.
9. Run lint / typecheck / all tests once more.

## 6. Problems met and how they were solved

- **A 1px border shifted positions**: at first the ruler had a `border`, which moved absolutely positioned children by 1px and made percentage ticks inaccurate. It became `box-shadow: inset` (which takes no space).
- **Ticks use percentage positions**: zooming only changes the ruler's width, so the 211 ticks need not be recreated every time.
- **The host must know when a drag is cancelled**: so `(old value, true)` is sent once (see 3.8).

## 7. How to verify

Run from the project root `docs-designer-template/`

```bash
# 1) lint, types and all unit tests
npm run lint
npm run typecheck
npm test

# 2) only the ruler tests
npx vitest run tests/unit/ruler

# 3) in a real browser (needs Chromium, for example at /opt/pw-browsers)
node tests/browser/ruler/ruler.spec.mjs
```

What you should see from step 3: 11 `ok` lines and `11 passed, 0 failed`.
Screenshots are saved in `tests/browser/ruler/__screens__/`:

- `ruler-initial.png` the initial state (horizontal + vertical ruler)
- `ruler-dragging.png` while dragging, with a tooltip showing the value
- `ruler-keyboard-focus.png` the keyboard focus ring
- `ruler-vertical.png` the vertical ruler
- `ruler-inch-zoom2.png` inch units at 200% zoom

To try it by hand: open `tests/browser/ruler/index.html` (it must be bundled first; the spec script does that in a temp directory) or run `npm run build` and call `createRuler` from `dist/`.

## 8. What is not done / cautions

- The ruler is not tied to the editor directly (the `ruler` layer may only import `spec`). Connecting it to the editor is the job of the `element`/`core` layers.
- The numbers on the ruler count from the paper edge (0 at the left edge), not from the margin as in Word.
- If the ruler is inside a container with CSS `transform: scale()`, the px values will be wrong; use the `zoom` option instead.
- Alt+drag may be taken by the window manager on some Linux systems (to move the window). It works normally on Windows, macOS and most browsers.
