/**
 * @param {unknown} body
 * @returns {{ ok: true, inputPath: string, outputPath: string, start: number, end: number, settings: any } | { ok: false, error: string }}
 */
function validateTrimRequest(body) {
  const inputPath = body?.inputPath;
  const outputPath = body?.outputPath;
  const start = Number(body?.start);
  const end = Number(body?.end);
  const settings = body?.settings ?? null;

  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    return { ok: false, error: 'inputPath is required' };
  }
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    return { ok: false, error: 'outputPath is required' };
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { ok: false, error: 'start and end must be numbers' };
  }
  if (start < 0 || end < 0) {
    return { ok: false, error: 'Times cannot be negative' };
  }
  if (start >= end) {
    return { ok: false, error: 'start must be less than end' };
  }
  return {
    ok: true,
    inputPath: inputPath.trim(),
    outputPath: outputPath.trim(),
    start,
    end,
    settings,
  };
}

module.exports = { validateTrimRequest };
