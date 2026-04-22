const fs = require('fs');
const path = require('path');
const { Blob } = require('node:buffer');

/**
 * @param {{ audioPath: string; apiKey: string; baseUrl: string; language?: 'th'|'en'; signal?: AbortSignal }} opts
 * @returns {Promise<{ text: string; segments: Array<{ start: number; end: number; text: string }> }>}
 */
async function transcribeOpenAiVerbose(opts) {
  const audioPath = path.resolve(opts.audioPath);
  if (!fs.existsSync(audioPath)) {
    const err = new Error('Audio file not found');
    err.code = 'ENOENT';
    throw err;
  }
  const apiKey = String(opts.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('OpenAI API key is not set');
  }
  const baseUrl = String(opts.baseUrl || 'https://api.openai.com').replace(/\/+$/, '');
  const buf = fs.readFileSync(audioPath);

  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'audio/wav' }), 'audio.wav');
  form.append('model', 'whisper-1');
  if (opts.language === 'th' || opts.language === 'en') {
    form.append('language', opts.language);
  }
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');

  const res = await fetch(`${baseUrl}/v1/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
    signal: opts.signal,
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Transcription failed (${res.status}): ${rawText.slice(0, 800)}`);
  }

  /** @type {any} */
  const data = JSON.parse(rawText);
  const text = typeof data.text === 'string' ? data.text : '';
  const rawSegs = Array.isArray(data.segments) ? data.segments : [];
  const segments = rawSegs
    .map((s) => {
      const start = Number(s.start);
      const end = Number(s.end);
      const t = typeof s.text === 'string' ? s.text.trim() : '';
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !t) return null;
      return { start, end, text: t };
    })
    .filter(Boolean);

  return { text, segments };
}

module.exports = { transcribeOpenAiVerbose };
