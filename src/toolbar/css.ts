/**
 * The toolbar stylesheet as a string, so the library works without any bundler CSS loader.
 * `createToolbar` mounts it once per document in a <style data-ddt-toolbar> element.
 *
 * Every colour is a CSS custom property with a fallback, so a host can theme the toolbar by setting the variables on the
 * toolbar's container (or any ancestor):
 *   --ddt-tb-bg  --ddt-tb-border  --ddt-tb-text  --ddt-tb-hover  --ddt-tb-pressed  --ddt-accent  --ddt-tb-panel-bg
 */
export const toolbarCss = `
.ddt-toolbar {
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  padding: 6px 8px;
  background: var(--ddt-tb-bg, #f8f9fb);
  border-bottom: 1px solid var(--ddt-tb-border, #d5d8de);
  color: var(--ddt-tb-text, #2b3240);
  font: 13px/1.2 system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Thai', sans-serif;
}
.ddt-toolbar *, .ddt-toolbar *::before, .ddt-toolbar *::after { box-sizing: border-box; }
.ddt-tb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 36px;
  height: 36px;
  padding: 0 6px;
  margin: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.ddt-tb-btn:hover:not(:disabled) { background: var(--ddt-tb-hover, #e8ebf0); }
.ddt-tb-btn:focus-visible { outline: 2px solid var(--ddt-accent, #2f80ed); outline-offset: 1px; }
.ddt-tb-btn[aria-pressed="true"], .ddt-tb-btn[aria-expanded="true"] { background: var(--ddt-tb-pressed, rgba(47, 128, 237, 0.14)); color: var(--ddt-accent, #2f80ed); }
.ddt-tb-size { min-width: 1.4em; font-size: 13px; font-variant-numeric: tabular-nums; text-align: left; }
.ddt-tb-size:empty { display: none; }
.ddt-tb-size-mixed .ddt-tb-size { font-size: 11px; }
.ddt-tb-btn:disabled { opacity: 0.4; cursor: default; }
.ddt-tb-btn .ddt-icon { flex: none; pointer-events: none; }
@media (pointer: coarse) { .ddt-tb-btn { min-width: 44px; height: 44px; } }
.ddt-tb-sep { width: 1px; height: 24px; margin: 0 6px; background: var(--ddt-tb-border, #d5d8de); }
.ddt-tb-group { display: inline-flex; border: 1px solid var(--ddt-tb-border, #d5d8de); border-radius: 6px; overflow: hidden; }
.ddt-tb-group .ddt-tb-btn { border-radius: 0; border: 0; }
.ddt-tb-group .ddt-tb-btn + .ddt-tb-btn { border-left: 1px solid var(--ddt-tb-border, #d5d8de); }
.ddt-tb-dd { position: relative; display: inline-block; }
.ddt-tb-font { min-width: 150px; justify-content: space-between; padding: 0 8px; }
.ddt-tb-style { min-width: 112px; justify-content: space-between; padding: 0 8px; }
.ddt-tb-font .ddt-tb-font-label, .ddt-tb-style .ddt-tb-font-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
.ddt-tb-panel {
  position: absolute;
  z-index: 30;
  top: calc(100% + 4px);
  left: 0;
  min-width: 100%;
  max-height: 320px;
  overflow: auto;
  padding: 4px;
  background: var(--ddt-tb-panel-bg, #fff);
  border: 1px solid var(--ddt-tb-border, #d5d8de);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(20, 30, 50, 0.16);
}
.ddt-tb-panel[hidden] { display: none; }
.ddt-tb-heading { padding: 6px 8px 2px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: #7a8394; }
.ddt-tb-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}
.ddt-tb-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 10px; font-size: 13px; }
.ddt-tb-field input { width: 76px; padding: 3px 6px; border: 1px solid var(--ddt-tb-border, #d5d8de); border-radius: 4px; font: inherit; color: inherit; background: #fff; }
.ddt-tb-item:disabled { opacity: 0.55; cursor: default; }
.ddt-tb-item:hover:not(:disabled), .ddt-tb-item:focus-visible { background: var(--ddt-tb-hover, #e8ebf0); outline: none; }
.ddt-tb-item .ddt-tb-tick { width: 16px; flex: none; color: var(--ddt-accent, #2f80ed); }
.ddt-tb-item .ddt-icon { width: 16px; height: 16px; }
.ddt-tb-swatch { width: 14px; height: 14px; flex: none; border: 1px solid var(--ddt-tb-border, #d5d8de); border-radius: 3px; background: linear-gradient(135deg, #fff 45%, #d93025 45%, #d93025 55%, #fff 55%); }
`
