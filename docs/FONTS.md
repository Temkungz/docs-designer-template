# Fonts

## Principle

The library **does not bundle any font** by default. The editor uses this CSS fallback list:

`'TH Sarabun New', 'THSarabunNew', 'Sarabun', 'Noto Sans Thai', 'Leelawadee UI', Tahoma, sans-serif`

If none of these fonts is installed on the user's machine, the browser falls back to another font. **Glyph widths differ
between fonts, so the page breaks fall in different places.**

## The toolbar font menu

The toolbar lists fonts by name (Thai and international groups, see `DEFAULT_FONTS`); choosing one only sets the CSS font stack, no file is downloaded.
Open fonts such as Prompt, Kanit or Roboto are fetched from Google Fonts **only when your page opts in**: `createToolbar({ webFonts: true })` or
`loadGoogleFonts(document, DEFAULT_FONTS)`. Without it those names fall back to another installed font. Replace or extend the list with the `fonts` option
(`source: 'custom'` marks a font your page loads itself).

## Apps that need identical pages on every machine

Load the font yourself with `@font-face` before you create the editor. The editor lays the document out again
automatically once the font has finished loading.

```css
@font-face { font-family: 'TH Sarabun New'; src: url('/fonts/THSarabun.ttf') format('truetype'); }
```

Declare `@font-face` in the normal page CSS, not inside a Shadow DOM. This is one of the reasons why
`<docs-designer-template>` uses the light DOM (see `docs/journal/M4-distribution.md`).

## License of TH Sarabun New

The license text that usually ships with the font is the "Font Computer Program License Agreement" of DIP & SIPA. It looks similar to
the SIL OFL: use and embedding are allowed, selling the font on its own is not, and there are "reserved names".
**This has not been checked in full legal detail**, so no font file is included in the npm package. Before you bundle a font with this
library (or with your own distribution), read the complete license text of that font and confirm that it allows what you intend to do.
(The automated tests use whatever Thai font the machine has, not TH Sarabun New.)
