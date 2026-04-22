/**
 * @param {unknown} body
 * @returns {{ ok: true, inputPath: string, duration: number | null, language: 'th'|'en'|null } | { ok: false, error: string }}
 */
function validateAiGenerateRequest(body) {
  const inputPath = body?.inputPath;
  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    return { ok: false, error: 'inputPath is required' };
  }
  const durationRaw = body?.duration;
  const duration = durationRaw != null && Number.isFinite(Number(durationRaw)) ? Number(durationRaw) : null;
  const rawLang = body?.language;
  const language = rawLang === 'th' ? 'th' : rawLang === 'en' ? 'en' : null;
  return {
    ok: true,
    inputPath: inputPath.trim(),
    duration: duration != null && duration > 0 ? duration : null,
    language,
  };
}

module.exports = { validateAiGenerateRequest };
