/**
 * Pure (no DOM, no Tiptap) rules of the page header and footer (since 0.29.0).
 *
 * A document may carry `headerFooter`: the text drawn at the top (header) and at the foot (footer) of every page. Each of the two holds up to three
 * sets of content, like Word: `default` (every page), `first` (page 1 when `layout.differentFirstPage` is on) and `even` (kept in the
 * document, not shown yet). A set is a small ProseMirror document: paragraphs with text, and the two fields `pageNumber` and `pageCount`.
 * The heights are never stored: they follow from the content.
 *
 *  - `normalizeHeaderFooter`    : any input -> a valid `headerFooter` value (never throws, reports what it had to change)
 *  - `isHeaderFooterSetEmpty`   : whether a set draws nothing (an empty header takes no room)
 *  - `headerFooterReserveMm`    : the room a header and a footer take from the text of every page
 */
import type { JsonNode } from './document.js'
import { sanitizeNode } from './sanitize.js'
import { pageSizeMm, MIN_CONTENT_MM, type PageLayout } from './layout.js'
import { tell, type ReportProblem } from './invalid-data.js'

export const HEADER_FOOTER_SLOTS = ['default', 'first', 'even'] as const
export type HeaderFooterSlot = (typeof HEADER_FOOTER_SLOTS)[number]
export type HeaderFooterKind = 'header' | 'footer'

/** The up to three sets of a header or of a footer. A slot that is left out draws nothing. */
export type HeaderFooterSets = Partial<Record<HeaderFooterSlot, JsonNode>>

/** What a document stores under `headerFooter`. */
export interface HeaderFooterJson {
  header?: HeaderFooterSets
  footer?: HeaderFooterSets
}

/** The nodes that a header or a footer shows. Anything else is kept in the document as it is, and not drawn. */
export const HEADER_FOOTER_NODE_TYPES: ReadonlySet<string> = new Set(['doc', 'paragraph', 'text', 'hardBreak', 'pageNumber', 'pageCount'])
/** The fields: they stand in a paragraph like a letter and show the number of the page and the number of pages. */
export const HEADER_FOOTER_FIELD_TYPES: ReadonlySet<string> = new Set(['pageNumber', 'pageCount'])

/** Distance of the header from the top edge, and of the footer from the bottom edge of the sheet, when the layout does not say (0.5 in, like Word). */
export const HEADER_FOOTER_DISTANCE_DEFAULT_MM = 12.7
export const HEADER_FOOTER_DISTANCE_MIN_MM = 0
export const HEADER_FOOTER_DISTANCE_MAX_MM = 60
/** Clear space between the header or footer and the text of the page, in millimetres. */
export const HEADER_FOOTER_GAP_DEFAULT_MM = 3
export const HEADER_FOOTER_GAP_MAX_MM = 20
/**
 * The footer stands at least this far above the bottom edge of the sheet (mm), on screen and in print, in every browser. Safari keeps about 14 to
 * 23 mm at the foot of the sheet for its own footer, depending on the printer and on its "Print headers and footers" setting, and a web page cannot
 * ask for it; a footer that stands lower would be moved to the next sheet. A bigger `footerDistanceMm` is used as it is.
 */
export const FOOTER_MIN_DISTANCE_DEFAULT_MM = 24
export const FOOTER_MIN_DISTANCE_MAX_MM = 60

/**
 * The words the editor of a header and a footer shows (since 0.30.0): the tab at the edge of the area being edited and the accessible name of the
 * box. English by default; `headerFooterOptions.labels` translates them. `{label}` and `{n}` in `editorLabel` are replaced.
 */
export interface HeaderFooterLabels {
  header: string
  footer: string
  /** The tab of the header (footer) of page 1 while `differentFirstPage` is on. */
  firstPageHeader: string
  firstPageFooter: string
  /** The accessible name of the box that is edited: `{label}` is one of the four words above, `{n}` the number of the page. */
  editorLabel: string
}

export const DEFAULT_HEADER_FOOTER_LABELS: HeaderFooterLabels = {
  header: 'Header',
  footer: 'Footer',
  firstPageHeader: 'First Page Header',
  firstPageFooter: 'First Page Footer',
  editorLabel: '{label}, page {n}',
}

/** The settings a developer can change (the option `headerFooterOptions`). */
export interface HeaderFooterOptions {
  /** The least distance of the footer from the bottom edge of the sheet (mm, default 24, see `FOOTER_MIN_DISTANCE_DEFAULT_MM`). 0 lets the footer stand at `footerDistanceMm`. */
  footerMinDistanceMm?: number
  /** Clear space between a header or footer and the text (mm, default 3). */
  gapMm?: number
  /** Whether a double click in the header or footer area of a page (or a double tap) opens it for editing. Default true. `false`: only `editHeaderFooter()` and the toolbar menu open it. */
  doubleClickToEdit?: boolean
  /** The words of the editor of a header and a footer (see `HeaderFooterLabels`). */
  labels?: Partial<HeaderFooterLabels>
}

/** `HeaderFooterOptions` with every value filled in and kept in range. */
export interface ResolvedHeaderFooterOptions {
  footerMinDistanceMm: number
  gapMm: number
  doubleClickToEdit: boolean
  labels: HeaderFooterLabels
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** `options` with the defaults filled in; a value that cannot be used is reported and replaced by the default. */
export function resolveHeaderFooterOptions(options: unknown, report?: ReportProblem, path = 'headerFooterOptions'): ResolvedHeaderFooterOptions {
  const out: ResolvedHeaderFooterOptions = {
    footerMinDistanceMm: FOOTER_MIN_DISTANCE_DEFAULT_MM,
    gapMm: HEADER_FOOTER_GAP_DEFAULT_MM,
    doubleClickToEdit: true,
    labels: { ...DEFAULT_HEADER_FOOTER_LABELS },
  }
  if (options === undefined || options === null) return out
  if (!isPlainObject(options)) {
    tell(report, 'not-an-object', path)
    return out
  }
  const take = (name: 'footerMinDistanceMm' | 'gapMm', max: number): void => {
    const value = options[name]
    if (value === undefined) return
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      tell(report, 'not-a-number', `${path}.${name}`)
      return
    }
    const used = clamp(value, 0, max)
    if (used !== value) tell(report, 'out-of-range', `${path}.${name}`, { value, min: 0, max, used })
    out[name] = used
  }
  take('footerMinDistanceMm', FOOTER_MIN_DISTANCE_MAX_MM)
  take('gapMm', HEADER_FOOTER_GAP_MAX_MM)
  if (options.doubleClickToEdit !== undefined) {
    if (typeof options.doubleClickToEdit === 'boolean') out.doubleClickToEdit = options.doubleClickToEdit
    else tell(report, 'unknown-option-value', `${path}.doubleClickToEdit`, { allowed: 'true or false', used: 'true' })
  }
  if (options.labels !== undefined) {
    if (!isPlainObject(options.labels)) tell(report, 'not-an-object', `${path}.labels`)
    else {
      for (const name of Object.keys(DEFAULT_HEADER_FOOTER_LABELS) as (keyof HeaderFooterLabels)[]) {
        const value = options.labels[name]
        if (value === undefined) continue
        if (typeof value === 'string' && value.trim() !== '') out.labels[name] = value
        else tell(report, 'unknown-option-value', `${path}.labels.${name}`, { allowed: 'a text', used: 'the default' })
      }
    }
  }
  return out
}

const emptySet = (): JsonNode => ({ type: 'doc', content: [{ type: 'paragraph' }] })

/** One set as a `doc` node of paragraphs: a bare list of nodes is wrapped, a node that is not a `doc` is wrapped, an empty one gets an empty paragraph. */
function normalizeSet(value: unknown, path: string, report?: ReportProblem): JsonNode | undefined {
  let input = value
  if (Array.isArray(input)) input = { type: 'doc', content: input }
  const node = sanitizeNode(input, 0, path, report)
  if (!node) return undefined
  const doc: JsonNode = node.type === 'doc' ? node : { type: 'doc', content: [node] }
  if (!doc.content || doc.content.length === 0) doc.content = emptySet().content
  // A node of a kind that a header or a footer does not draw (yet) stays in the document, so it is saved again as it came.
  const noted = new Set<string>()
  const visit = (n: JsonNode, at: string): void => {
    if (n.type && !HEADER_FOOTER_NODE_TYPES.has(n.type) && !noted.has(n.type)) {
      noted.add(n.type)
      tell(report, 'header-footer-unsupported', at, { node: n.type })
    }
    n.content?.forEach((child, i) => visit(child, `${at}.content[${i}]`))
  }
  visit(doc, path)
  return doc
}

/**
 * Any input -> a valid `headerFooter` value, or `undefined` when the document has none. Never throws and never changes `input`; `report` hears about
 * everything that was given but could not be used as it is.
 */
export function normalizeHeaderFooter(input: unknown, report?: ReportProblem): HeaderFooterJson | undefined {
  if (input === undefined || input === null) return undefined
  if (!isPlainObject(input)) {
    tell(report, 'not-an-object', 'headerFooter')
    return undefined
  }
  const out: HeaderFooterJson = {}
  for (const key of Object.keys(input)) {
    if (key === 'header' || key === 'footer') continue
    // Other keys of the object are not used; they are left out, so the saved value is a clean one.
    tell(report, 'unknown-option-value', `headerFooter.${key}`, { allowed: "'header' or 'footer'", used: 'ignored' })
  }
  for (const kind of ['header', 'footer'] as const) {
    const sets = input[kind]
    if (sets === undefined || sets === null) continue
    if (!isPlainObject(sets)) {
      tell(report, 'not-an-object', `headerFooter.${kind}`)
      continue
    }
    const clean: HeaderFooterSets = {}
    for (const slot of Object.keys(sets)) {
      if (!(HEADER_FOOTER_SLOTS as readonly string[]).includes(slot)) {
        tell(report, 'unknown-option-value', `headerFooter.${kind}.${slot}`, { allowed: "'default', 'first' or 'even'", used: 'ignored' })
        continue
      }
      if (sets[slot] === undefined || sets[slot] === null) continue
      const node = normalizeSet(sets[slot], `headerFooter.${kind}.${slot}`, report)
      if (node) clean[slot as HeaderFooterSlot] = node
    }
    if (Object.keys(clean).length > 0) out[kind] = clean
  }
  return out.header || out.footer ? out : undefined
}

/** A copy that shares nothing with `value`, so a host cannot change what the editor holds. */
export function cloneHeaderFooter(value: HeaderFooterJson | undefined): HeaderFooterJson | undefined {
  return value === undefined ? undefined : (JSON.parse(JSON.stringify(value)) as HeaderFooterJson)
}

/** Whether a set draws nothing: no text, no field and no node of another kind. An empty header or footer takes no room. */
export function isHeaderFooterSetEmpty(set: JsonNode | undefined): boolean {
  if (!set) return true
  const visit = (node: JsonNode): boolean => {
    if (node.type === 'text') return typeof node.text === 'string' && node.text !== ''
    if (node.type === 'doc' || node.type === 'paragraph' || node.type === 'hardBreak') return (node.content ?? []).some(visit)
    return true
  }
  return !visit(set)
}

/** The sets that are drawn: `default` always, `first` when the layout has a different first page (`even` is only stored). */
export function shownHeaderFooterSlots(layout: Pick<PageLayout, 'differentFirstPage'>): HeaderFooterSlot[] {
  return layout.differentFirstPage ? ['default', 'first'] : ['default']
}

/** The set of a page (0-based) of a header or a footer, or `undefined` when that page draws nothing there. */
export function headerFooterSetForPage(sets: HeaderFooterSets | undefined, page: number, layout: Pick<PageLayout, 'differentFirstPage'>): JsonNode | undefined {
  if (!sets) return undefined
  return layout.differentFirstPage && page === 0 ? sets.first : sets.default
}

/** Whether a footer with content is drawn (any of its shown sets). The page number of the old kind is then not drawn, a footer field takes its place. */
export function hasFooterContent(headerFooter: HeaderFooterJson | undefined, layout: Pick<PageLayout, 'differentFirstPage'>): boolean {
  return shownHeaderFooterSlots(layout).some((slot) => !isHeaderFooterSetEmpty(headerFooter?.footer?.[slot]))
}

/** Where a header and a footer stand, from the layout: the distances from the edges of the sheet (the footer not closer than `footerMinDistanceMm`). */
export function headerFooterDistancesMm(layout: Pick<PageLayout, 'headerDistanceMm' | 'footerDistanceMm'>, options: ResolvedHeaderFooterOptions): { header: number; footer: number } {
  return {
    header: layout.headerDistanceMm ?? HEADER_FOOTER_DISTANCE_DEFAULT_MM,
    footer: Math.max(layout.footerDistanceMm ?? HEADER_FOOTER_DISTANCE_DEFAULT_MM, options.footerMinDistanceMm),
  }
}

export interface HeaderFooterReserve {
  /** How far the text of a page starts below the top edge at least (0 = no header). */
  topMm: number
  /** How far the text of a page ends above the bottom edge at least (0 = no footer). */
  bottomMm: number
  /** The height of the header and the footer that is drawn (a header or footer that does not fit is cut at this height), the same on every page. */
  headerMm: number
  footerMm: number
  /** Where the header and the footer stand (mm from the top and from the bottom edge of the sheet). */
  headerDistanceMm: number
  footerDistanceMm: number
}

/**
 * The room a header and a footer take from the text of every page. `headerMm` / `footerMm` are the heights of the tallest shown set of each
 * (0 = nothing to draw: it takes no room). The text starts below `headerDistance + headerMm + gap` and ends above `footerDistance + footerMm + gap`,
 * and where the margin of the page reaches further the margin wins (`pageMetricsPx` takes the larger). When both together would leave less than
 * `MIN_CONTENT_MM` for the text, the heights are drawn smaller in the same proportion (the content stays in the document, only the drawing is cut).
 */
export function headerFooterReserveMm(layout: PageLayout, headerMm: number, footerMm: number, options: ResolvedHeaderFooterOptions): HeaderFooterReserve {
  const distance = headerFooterDistancesMm(layout, options)
  let header = Math.max(0, headerMm)
  let footer = Math.max(0, footerMm)
  const fixed = (header > 0 ? distance.header + options.gapMm : 0) + (footer > 0 ? distance.footer + options.gapMm : 0)
  const room = pageSizeMm(layout).height - MIN_CONTENT_MM
  if (header + footer > 0 && fixed + header + footer > room) {
    const k = Math.min(1, Math.max(0, (room - fixed) / (header + footer)))
    header *= k
    footer *= k
  }
  return {
    topMm: header > 0 ? distance.header + header + options.gapMm : 0,
    bottomMm: footer > 0 ? distance.footer + footer + options.gapMm : 0,
    headerMm: header,
    footerMm: footer,
    headerDistanceMm: distance.header,
    footerDistanceMm: distance.footer,
  }
}

/**
 * `value` with one set replaced (since 0.30.0): the header or footer `kind`, the slot `slot`. A set that draws nothing (an emptied header) is taken out,
 * so that a header the person has cleared is no header at all and a document without any is saved without the key. Returns a new value and leaves `value`
 * alone; the result is as clean as `normalizeHeaderFooter` makes it.
 */
export function replaceHeaderFooterSet(value: HeaderFooterJson | undefined, kind: HeaderFooterKind, slot: HeaderFooterSlot, set: JsonNode | undefined): HeaderFooterJson | undefined {
  const next: HeaderFooterJson = cloneHeaderFooter(value) ?? {}
  const sets: HeaderFooterSets = { ...(next[kind] ?? {}) }
  if (set === undefined || isHeaderFooterSetEmpty(set)) delete sets[slot]
  else sets[slot] = JSON.parse(JSON.stringify(set)) as JsonNode
  if (Object.keys(sets).length > 0) next[kind] = sets
  else delete next[kind]
  return normalizeHeaderFooter(next)
}

/** The slot that a page (0-based) edits or shows: `first` for page 1 when the layout has a different first page, else `default`. */
export function headerFooterSlotForPage(page: number, layout: Pick<PageLayout, 'differentFirstPage'>): HeaderFooterSlot {
  return layout.differentFirstPage && page === 0 ? 'first' : 'default'
}
