/**
 * The report of data that cannot be used as it is. Every problem has a `code`, the place (`path`) and its values (`params`), so a host
 * can word it in its own language: `formatInvalidDataIssue(issue, myTexts)`. Pure, no DOM.
 */

/** The English text of every problem; `{name}` is filled from `params`. A translation has the same keys. */
export const INVALID_DATA_MESSAGES = {
  'document-not-an-object': 'must be an object',
  'document-is-a-string': 'must be an object (parse a JSON string first)',
  'content-missing': 'is missing',
  'content-not-a-node': 'must be a document node (it needs a "type")',
  'content-unreadable': 'could not be read, an empty page is used',
  'wrong-version': 'expected "{expected}", read as that',
  'not-a-node': 'not a node (it needs a "type"), left out',
  'too-deep': 'nested deeper than {max} levels, left out',
  'not-an-array': 'must be an array, left out',
  'attrs-not-an-object': 'must be an object, left out',
  'mark-without-type': 'a mark without a "type", left out',
  'text-not-a-string': 'a text node needs a string, left out',
  'unknown-mark': 'the editor has no "{mark}" mark, removed',
  'repeated-mark': 'a second "{mark}" mark on the same text, removed',
  'misplaced-block': 'does not fit the document structure, kept as a locked block',
  'load-failed': 'the editor could not load it',
  'not-an-object': 'must be an object, ignored',
  'not-a-number': 'not a number, ignored',
  'out-of-range': '{value} is outside {min} to {max}, used {used}',
  'unknown-size': 'must be one of {allowed}, ignored',
  'needs-custom-size': 'only used with size "custom", ignored',
  'margin-too-large': '{value} mm does not fit this paper, used {used}',
  'not-a-boolean': 'must be true or false, ignored',
  'unknown-option-value': 'must be {allowed}, used {used}',
  'attribute-not-an-object': 'must be a JSON object, ignored',
  'invalid-json': 'not valid JSON, ignored ({detail})',
  'header-footer-unsupported': 'a "{node}" is not drawn in a header or footer, kept as it is',
} as const

export type InvalidDataIssueCode = keyof typeof INVALID_DATA_MESSAGES

export interface InvalidDataIssue {
  code: InvalidDataIssueCode
  /** Where: `layout.marginsMm.top`, `content.content[2]`, `options.tabKey`, `attribute "value"`. */
  path: string
  params: Record<string, string | number>
  /** The English sentence, `<path>: <text>`. */
  message: string
}

/** What a load tells about the data it was given. */
export interface InvalidDataReport {
  /**
   * `rejected`: nothing could be read, the document was not replaced. `repaired`: it was used, with the parts listed in `errors`
   * changed, left out or locked. `invalid-json`: an attribute did not hold JSON and was ignored.
   */
  code: 'rejected' | 'repaired' | 'invalid-json'
  /** One line per problem: where, what is wrong and what was done. */
  errors: string[]
  /** The same problems in the same order, with their codes. */
  issues: InvalidDataIssue[]
}

/** Hears about one problem: the English line, and the same as data. */
export type ReportProblem = (message: string, issue: InvalidDataIssue) => void

/** `<path>: <text>`. `messages` may translate any of the codes; the rest stays English. */
export function formatInvalidDataIssue(
  issue: Pick<InvalidDataIssue, 'code' | 'path' | 'params'>,
  messages: Partial<Record<InvalidDataIssueCode, string>> = {},
): string {
  const text = (messages[issue.code] ?? INVALID_DATA_MESSAGES[issue.code]).replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(issue.params, name) ? String(issue.params[name]) : whole,
  )
  return `${issue.path}: ${text}`
}

export function invalidDataIssue(code: InvalidDataIssueCode, path: string, params: Record<string, string | number> = {}): InvalidDataIssue {
  return { code, path, params, message: formatInvalidDataIssue({ code, path, params }) }
}

/** The same problem seen from one level up (`options.layout.…`). */
export function prefixIssue(prefix: string, issue: InvalidDataIssue): InvalidDataIssue {
  return invalidDataIssue(issue.code, prefix + issue.path, issue.params)
}

export function invalidDataReport(code: InvalidDataReport['code'], issues: InvalidDataIssue[]): InvalidDataReport {
  return { code, errors: issues.map((issue) => issue.message), issues }
}

export function tell(report: ReportProblem | undefined, code: InvalidDataIssueCode, path: string, params?: Record<string, string | number>): void {
  if (!report) return
  const issue = invalidDataIssue(code, path, params)
  report(issue.message, issue)
}
