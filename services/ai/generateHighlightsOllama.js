/**
 * Generate highlight ranges using Ollama's native chat API.
 *
 * Ollama default: http://localhost:11434
 * Endpoint: POST /api/chat
 *
 * @param {{
 *   baseUrl: string;
 *   model: string;
 *   videoDurationSec: number;
 *   transcriptSegments: Array<{ start: number; end: number; text: string }>;
 *   maxHighlights: number;
 *   maxTotalSec: number;
 *   maxPerSec: number;
 *   signal?: AbortSignal;
 * }} opts
 * @returns {Promise<Array<{ start: number; end: number; text: string }>>}
 */
async function generateHighlightsOllama(opts) {
  const baseUrl = String(opts.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
  const model = typeof opts.model === 'string' && opts.model.trim() ? opts.model.trim() : 'llama3.1:8b';

  const dur = Math.max(0, Number(opts.videoDurationSec) || 0);
  const maxN = Math.max(1, Math.floor(Number(opts.maxHighlights) || 6));
  const maxTotal = Math.max(1, Number(opts.maxTotalSec) || 60);
  const maxPer = Math.max(1, Number(opts.maxPerSec) || 15);

  const segs = Array.isArray(opts.transcriptSegments) ? opts.transcriptSegments : [];

  const system = [
    'You pick short highlight clips for a vertical social reel.',
    'Return JSON ONLY with shape: {"highlights":[{"start":number,"end":number,"text":"short on-screen caption"}]}.',
    'Rules:',
    `- Each highlight must be 0 <= start < end <= ${dur.toFixed(3)}.`,
    `- At most ${maxN} highlights.`,
    `- Sum duration must be <= ${maxTotal.toFixed(3)} seconds.`,
    `- Each highlight duration must be <= ${maxPer.toFixed(3)} seconds.`,
    '- Highlights must not overlap.',
    '- Captions must be concise (<= 90 chars), same language as transcript.',
    '- Prefer segment boundary alignment when possible.',
  ].join(' ');

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: JSON.stringify({
            videoDurationSec: dur,
            transcriptSegments: segs.map((s) => ({ start: s.start, end: s.end, text: s.text })),
          }),
        },
      ],
    }),
    signal: opts.signal,
  });

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Ollama highlight failed (${res.status}): ${raw.slice(0, 800)}`);
  }

  /** @type {any} */
  const data = JSON.parse(raw);
  const content = data?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Ollama returned empty content');
  }

  let jsonText = content.trim();
  if (jsonText.startsWith('```')) {
    jsonText = jsonText.replace(/^```[a-zA-Z0-9_-]*\s*/m, '').replace(/```\s*$/m, '').trim();
  }

  /** @type {any} */
  const parsed = JSON.parse(jsonText);
  const rawH = Array.isArray(parsed.highlights) ? parsed.highlights : [];

  /** @type {Array<{ start: number; end: number; text: string }>} */
  const cleaned = [];
  for (const h of rawH) {
    const start = Number(h?.start);
    const end = Number(h?.end);
    const text = typeof h?.text === 'string' ? h.text.trim() : '';
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) continue;
    const s = Math.max(0, start);
    const e = Math.min(dur > 0 ? dur : end, end);
    if (!(e > s)) continue;
    const cappedEnd = Math.min(e, s + maxPer);
    cleaned.push({ start: s, end: cappedEnd, text: text.slice(0, 120) });
  }

  cleaned.sort((a, b) => a.start - b.start);

  /** @type {Array<{ start: number; end: number; text: string }>} */
  const nonOverlap = [];
  let lastEnd = -1;
  let total = 0;
  for (const h of cleaned) {
    if (nonOverlap.length >= maxN) break;
    if (h.start < lastEnd) continue;
    let durH = h.end - h.start;
    if (durH > maxPer) durH = maxPer;
    if (total + durH > maxTotal) {
      const room = Math.max(0, maxTotal - total);
      if (room < 1) break;
      durH = Math.min(durH, room);
    }
    const end2 = h.start + durH;
    if (!(end2 > h.start)) break;
    nonOverlap.push({ start: h.start, end: end2, text: h.text });
    lastEnd = end2;
    total += end2 - h.start;
    if (total >= maxTotal - 1e-3) break;
  }

  return nonOverlap;
}

module.exports = { generateHighlightsOllama };

