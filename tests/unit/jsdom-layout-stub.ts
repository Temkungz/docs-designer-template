// jsdom does no layout, but pagination measures text with Range#getClientRects. Return "no rects":
// every document is then measured as one empty page, which is all the unit tests need.
export function stubRangeRects(): void {
  const proto = Range.prototype as unknown as { getClientRects?: () => unknown; getBoundingClientRect?: () => unknown }
  if (!proto.getClientRects) proto.getClientRects = () => []
  if (!proto.getBoundingClientRect) proto.getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 })
}
