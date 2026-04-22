const { segmentsListHasOverlap } = require('./segmentOverlap.cjs');

/**
 * @param {unknown} body
 * @returns {{ ok: true, inputPath: string, outputPath: string, segments: Array<{ start: number, end: number }>, duration: number | null } | { ok: false, error: string }}
 */
function validateMergeRequest(body) {
  const inputPath = body?.inputPath;
  const outputPath = body?.outputPath;
  const rawSegments = body?.segments;
  const duration = body?.duration != null ? Number(body.duration) : null;
  const settings = body?.settings ?? null;

  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    return { ok: false, error: 'inputPath is required' };
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    return { ok: false, error: 'outputPath is required' };
  }
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    return { ok: false, error: 'At least one segment is required' };
  }

  const segments = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const s = rawSegments[i];
    const start = Number(s?.start);
    const end = Number(s?.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      return { ok: false, error: `Segment ${i + 1}: invalid start/end` };
    }
    if (start < 0 || end < 0) {
      return { ok: false, error: `Segment ${i + 1}: times cannot be negative` };
    }
    if (start >= end) {
      return { ok: false, error: `Segment ${i + 1}: start must be less than end` };
    }
    if (Number.isFinite(duration) && duration > 0) {
      const eps = 0.05;
      if (end > duration + eps) {
        return { ok: false, error: `Segment ${i + 1}: end exceeds video duration` };
      }
      if (start > duration + eps) {
        return { ok: false, error: `Segment ${i + 1}: start exceeds video duration` };
      }
    }
    segments.push({ start, end });
  }

  if (segmentsListHasOverlap(segments)) {
    return { ok: false, error: 'Segments overlap; remove or adjust overlapping ranges' };
  }

  return {
    ok: true,
    inputPath: inputPath.trim(),
    outputPath: outputPath.trim(),
    segments,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    settings,
  };
}

module.exports = { validateMergeRequest };
