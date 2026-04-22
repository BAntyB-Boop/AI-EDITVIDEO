/**
 * Ask the model to pick non-overlapping highlight ranges aligned to transcript segments.
 * @param {{
 *   apiKey: string;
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
async function generateHighlightsOpenAi(opts) {
  const apiKey = String(opts.apiKey || '').trim();
  if (!apiKey) throw new Error('OpenAI API key is not set');
  const baseUrl = String(opts.baseUrl || 'https://api.openai.com').replace(/\/+$/, '');
  const model = typeof opts.model === 'string' && opts.model.trim() ? opts.model.trim() : 'gpt-4o-mini';

  const dur = Math.max(0, Number(opts.videoDurationSec) || 0);
  const maxN = Math.max(1, Math.floor(Number(opts.maxHighlights) || 6));
  const maxTotal = Math.max(1, Number(opts.maxTotalSec) || 60);
  const maxPer = Math.max(1, Number(opts.maxPerSec) || 15);

  const segs = Array.isArray(opts.transcriptSegments) ? opts.transcriptSegments : [];
  const payload = {
    model,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: [
          'You pick short highlight clips for a vertical social reel.',
          'Return JSON ONLY with shape: {"highlights":[{"start":number,"end":number,"text":"short on-screen caption"}]}.',
          'Rules:',
          `- Each highlight must be a single continuous range with 0 <= start < end <= ${dur.toFixed(3)}.`,
          `- At most ${maxN} highlights.`,
          `- Sum of (end-start) must be <= ${maxTotal.toFixed(3)} seconds.`,
          `- Each highlight duration must be <= ${maxPer.toFixed(3)} seconds.`,
          '- Highlights must not overlap.',
          '- Prefer punchy moments; captions must be concise (<= 90 chars), same language as transcript.',
          '- Choose start/end times that align with provided transcript segment boundaries when possible.',
        ].join(' '),
      },
      {
        role: 'user',
        content: JSON.stringify({
          videoDurationSec: dur,
          transcriptSegments: segs.map((s) => ({
            start: s.start,
            end: s.end,
            text: s.text,
          })),
        }),
      },
    ],
  };

  const res = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Highlight model failed (${res.status}): ${rawText.slice(0, 800)}`);
  }

  /** @type {any} */
  const data = JSON.parse(rawText);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Highlight model returned empty content');
  }

  let jsonText = content.trim();
  if (jsonText.startsWith('```')) {
    jsonText = jsonText.replace(/^```[a-zA-Z0-9_-]*\s*/m, '').replace(/```\s*$/m, '').trim();
  }

  /** @type {any} */
  const parsed = JSON.parse(jsonText);
  const raw = Array.isArray(parsed.highlights) ? parsed.highlights : [];

  /** @type {Array<{ start: number; end: number; text: string }>} */
  const cleaned = [];
  for (const h of raw) {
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
    if (durH > maxPer) {
      durH = maxPer;
    }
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

module.exports = { generateHighlightsOpenAi };
