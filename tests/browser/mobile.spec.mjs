// Phone emulation. Run: node tests/browser/mobile.spec.mjs
// Playwright can only emulate the viewport, user agent, touch and device pixel ratio of a phone (Chromium: Pixel 7, WebKit: iPhone 13).
// It does not emulate the phone keyboard or an input method, and it is not the real Safari, so this spec catches layout and touch
// regressions only. Typing Thai with a phone keyboard has to be tried on a real device. Firefox does not support `isMobile`: skipped there.
import assert from "node:assert/strict";
import { devices } from "playwright";
import { browserName, launch, makeDoc } from "./_shared/harness.mjs";
import { bundleStandalone, makeChecker } from "./_shared/bundles.mjs";

if (browserName === "firefox") {
  console.log(
    "skip - Firefox does not support mobile emulation (isMobile); run with DDT_BROWSER=chromium or webkit",
  );
  process.exit(0);
}

const profileName = browserName === "webkit" ? "iPhone 13" : "Pixel 7";
const profile = { ...devices[profileName] };
delete profile.defaultBrowserType;
const browser = await launch();
const context = await browser.newContext(profile);
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
await page.setContent(
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><docs-designer-template id="ed" toolbar ruler></docs-designer-template></body></html>',
);
await page.addScriptTag({ content: await bundleStandalone() });
const { state, check } = makeChecker();
console.log(
  `emulating ${profileName} in ${browserName}: ${profile.viewport.width}x${profile.viewport.height}`,
);

const filler = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
const doc = makeDoc([`START ${filler}`, filler, filler]);
await page.evaluate((d) => {
  document.getElementById("ed").value = d;
}, doc);
await page.waitForFunction(
  () => document.getElementById("ed")?.getPageCount?.() > 1,
);
const settle = () =>
  page.evaluate(
    () =>
      new Promise((r) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(r, 60)),
        ),
      ),
  );

await check("the editor lays out several pages on a phone", async () => {
  const pages = await page.evaluate(() =>
    document.getElementById("ed").getPageCount(),
  );
  assert.ok(pages >= 2, `pages=${pages}`);
});

await check(
  "the toolbar wraps inside the phone width: no button is cut off at the right edge",
  async () => {
    const out = await page.evaluate(() => {
      const chrome = document
        .querySelector(".ddt-element-chrome")
        .getBoundingClientRect();
      const buttons = [
        ...document.querySelectorAll(".ddt-toolbar .ddt-tb-btn"),
      ];
      const outside = buttons.filter((b) => {
        const r = b.getBoundingClientRect();
        return (
          r.width > 0 &&
          (r.right > chrome.right + 1 || r.left < chrome.left - 1)
        );
      });
      return {
        buttons: buttons.length,
        outside: outside.map((b) => b.getAttribute("data-ddt-item")),
        chromeWidth: chrome.width,
      };
    });
    assert.ok(out.buttons > 5, `buttons=${out.buttons}`);
    assert.deepEqual(out.outside, [], `cut off at width ${out.chromeWidth}`);
  },
);

await check(
  "touch targets: with a coarse pointer every toolbar button is at least 44 px tall",
  async () => {
    const out = await page.evaluate(() => ({
      coarse: window.matchMedia("(pointer: coarse)").matches,
      small: [...document.querySelectorAll(".ddt-toolbar .ddt-tb-btn")].filter(
        (b) =>
          b.getBoundingClientRect().width > 0 &&
          b.getBoundingClientRect().height < 44,
      ).length,
    }));
    if (!out.coarse)
      return console.log(
        "     (this engine reports a fine pointer under emulation, nothing to check)",
      );
    assert.equal(out.small, 0);
  },
);

await check("tapping the page and typing inserts text", async () => {
  const pos = await page.evaluate(() => {
    const r = document.querySelector(".ProseMirror p").getBoundingClientRect();
    return { x: Math.round(r.left + 40), y: Math.round(r.top + 10) };
  });
  await page.touchscreen.tap(pos.x, pos.y);
  await page.keyboard.insertText("TAPPED ");
  await settle();
  const text = await page.evaluate(() =>
    JSON.stringify(document.getElementById("ed").getValue().content),
  );
  assert.match(text, /TAPPED/);
});

await check("tapping the Bold button then typing makes bold text", async () => {
  await page.touchscreen.tap(
    ...(await page.evaluate(() => {
      const r = document
        .querySelector('.ddt-toolbar [aria-label="Bold"]')
        .getBoundingClientRect();
      return [
        Math.round(r.left + r.width / 2),
        Math.round(r.top + r.height / 2),
      ];
    })),
  );
  await page.keyboard.insertText("BOLDWORD");
  await settle();
  const content = await page.evaluate(
    () => document.getElementById("ed").getValue().content,
  );
  const runs = [];
  const walk = (n) =>
    n.type === "text" ? runs.push(n) : (n.content ?? []).forEach(walk);
  walk(content);
  const run = runs.find((n) => n.text.includes("BOLDWORD"));
  assert.ok(
    run?.marks?.some((m) => m.type === "bold"),
    `BOLDWORD run: ${JSON.stringify(run)}`,
  );
});

await check(
  "the last page can be reached by scrolling the phone page",
  async () => {
    const out = await page.evaluate(async () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((r) => setTimeout(r, 100));
      const pages = [
        ...document.querySelectorAll(".ProseMirror"),
      ][0].getBoundingClientRect();
      return {
        scrolled: window.scrollY,
        bottom: Math.round(pages.bottom),
        vh: window.innerHeight,
      };
    });
    assert.ok(out.scrolled > 0, `scrollY=${out.scrolled}`);
    assert.ok(
      out.bottom <= out.vh + 2,
      `the page bottom (${out.bottom}) is below the screen (${out.vh})`,
    );
  },
);

await check(
  "the table menu's size grid fits the screen and a tap on a cell inserts a table of that size (touch)",
  async () => {
    await page.tap('.ddt-toolbar [aria-label="Table"]');
    await page.waitForSelector(".ddt-tb-panel:not([hidden]) .ddt-tb-picker-grid");
    const out = await page.evaluate(() => {
      const panel = document.querySelector(".ddt-tb-panel:not([hidden])");
      const grid = panel.querySelector(".ddt-tb-picker-grid");
      const cols = Number(grid.style.getPropertyValue("--ddt-tb-picker-cols"));
      const cell = grid.children[2 * cols + 3].getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        vw: window.innerWidth,
        cell: Math.round(cell.width),
        x: cell.left + cell.width / 2,
        y: cell.top + cell.height / 2,
      };
    });
    assert.ok(out.left >= 0 && out.right <= out.vw, JSON.stringify(out));
    assert.ok(out.cell >= 20, `a cell is ${out.cell}px wide: too small for a finger`);
    await page.touchscreen.tap(out.x, out.y);
    await settle();
    const t = await page.evaluate(() => {
      const found = [];
      const walk = (n) =>
        n.type === "table" ? found.push(n) : (n.content ?? []).forEach(walk);
      walk(document.getElementById("ed").getValue().content);
      return found.map((n) => [n.content.length, n.content[0].content.length]);
    });
    assert.deepEqual(t, [[3, 4]]);
    assert.equal(await page.isVisible(".ddt-tb-panel:not([hidden])"), false);
  },
);

await check(
  "a finger that presses on the size grid and drags over it chooses the cell it lets go on, also past the edge where the grid grows (Chromium)",
  async () => {
    if (browserName !== "chromium") return console.log("  (WebKit cannot send a touch drag: checked with the mouse in qa/table-create)");
    await page.tap('.ddt-toolbar [aria-label="Table"]');
    await page.waitForSelector(".ddt-tb-panel:not([hidden]) .ddt-tb-picker-grid");
    const cdp = await page.context().newCDPSession(page);
    const at = (r, c) =>
      page.evaluate(
        ({ r, c }) => {
          const grid = document.querySelector(".ddt-tb-picker-grid");
          const cols = Number(grid.style.getPropertyValue("--ddt-tb-picker-cols"));
          const b = grid.children[(r - 1) * cols + (c - 1)].getBoundingClientRect();
          return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        },
        { r, c },
      );
    const touch = (type, p) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: p.x, y: p.y }] });
    let p = await at(1, 1);
    await touch("touchStart", p);
    for (const [r, c] of [[2, 3], [4, 5], [6, 4]]) {
      p = await at(r, c);
      await touch("touchMove", p);
    }
    await settle();
    const label = await page.evaluate(() => document.querySelector(".ddt-tb-picker-label").textContent);
    assert.equal(label, "6 \u00d7 4");
    await touch("touchEnd", p);
    await settle();
    const t = await page.evaluate(() => {
      const found = [];
      const walk = (n) => {
        if (n.type === "table") found.push(n);
        (n.content ?? []).forEach(walk);
      };
      walk(document.getElementById("ed").getValue().content);
      return found.map((n) => [n.content.length, n.content[0].content.length]);
    });
    assert.deepEqual(t.map((x) => x.join("x")).sort(), ["3x4", "6x4"]); // the one of the tap before, and this one (in a cell of it: the caret was there)
  },
);

await check("no console / page errors", async () => {
  assert.deepEqual(errors, []);
});

await browser.close();
if (state.failures) {
  console.log(`\n${state.failures} mobile check(s) failed`);
  process.exit(1);
}
console.log("\nmobile browser checks passed");
