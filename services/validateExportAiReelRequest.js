const { segmentsListHasOverlap } = require('./segmentOverlap.cjs');

/**
 * @param {unknown} body
 * @returns {{
 *   ok: true;
 *   inputPath: string;
 *   outputPath: string;
 *   segments: Array<{ start: number; end: number; caption?: string }>;
 *   duration: number | null;
 *   language: 'th'|'en';
 *   settings: any;
 *   effects: any[];
 * } | { ok: false; error: string }}
 */
function validateExportAiReelRequest(body) {
  const inputPath = body?.inputPath;
  const outputPath = body?.outputPath;
  const rawSegments = body?.segments;
  const duration = body?.duration != null ? Number(body.duration) : null;
  const settings = body?.settings ?? null;
  const effects = Array.isArray(body?.effects) ? body.effects : [];
  const language = body?.language === 'th' ? 'th' : 'en';

  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    return { ok: false, error: 'inputPath is required' };
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    return { ok: false, error: 'outputPath is required' };
  }
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    return { ok: false, error: 'At least one segment is required' };
  }

  /** @type {Array<{ start: number; end: number; caption?: string }>} */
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
    const cap = s?.caption;
    const caption = typeof cap === 'string' && cap.trim() ? cap.trim() : undefined;
    const row = { start, end };
    if (caption) row.caption = caption;
    segments.push(row);
  }

  const ranges = segments.map((s) => ({ start: s.start, end: s.end }));
  if (segmentsListHasOverlap(ranges)) {
    return { ok: false, error: 'Segments overlap; remove or adjust overlapping ranges' };
  }

  return {
    ok: true,
    inputPath: inputPath.trim(),
    outputPath: outputPath.trim(),
    segments,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    language,
    settings,
    effects,
  };
}

module.exports = { validateExportAiReelRequest };
