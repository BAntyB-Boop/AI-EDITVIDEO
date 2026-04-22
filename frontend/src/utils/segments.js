/**
 * @param {{ start: number; end: number }} a
 * @param {{ start: number; end: number }} b
 */
export function segmentsOverlap(a, b) {
  return a.start < b.end && b.start < a.end;
}

/**
 * @param {{ start: number; end: number }} candidate
 * @param {Array<{ start: number; end: number }>} existing
 */
export function overlapsAny(candidate, existing) {
  return existing.some((s) => segmentsOverlap(candidate, s));
}

/** True if any two segments in the list overlap (by time range). */
export function segmentsListHasOverlap(list) {
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (segmentsOverlap(list[i], list[j])) {
        return true;
      }
    }
  }
  return false;
}
