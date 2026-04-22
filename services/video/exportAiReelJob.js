const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { trimVideoJob, concatPartsToOutput } = require('../videoService.js');
const { buildAssLinePop } = require('../subtitle/assLinePop.js');
const { buildReelSubtitlesFilter } = require('./buildReelSubtitlesFilter.js');
const { runFfmpegSpawn } = require('../runFfmpegSpawn.js');

function normalizeEncodeSettings(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const preset = typeof s.preset === 'string' && s.preset.trim() ? s.preset.trim() : 'veryfast';
  const crf = Number.isFinite(Number(s.crf)) ? Number(s.crf) : 23;
  const audioBitrate = typeof s.audioBitrate === 'string' && s.audioBitrate.trim() ? s.audioBitrate.trim() : '192k';
  return { preset, crf, audioBitrate };
}

/**
 * Map ordered source segments to concatenated timeline for subtitles.
 * @param {Array<{ start: number; end: number; caption?: string }>} segments
 */
function buildSubtitleSegmentsForConcat(segments) {
  let t = 0;
  /** @type {Array<{ start: number; end: number; text: string }>} */
  const out = [];
  for (const seg of segments) {
    const start = Number(seg?.start);
    const end = Number(seg?.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const cap = typeof seg?.caption === 'string' ? seg.caption.trim() : '';
    if (!cap) {
      t += end - start;
      continue;
    }
    const dur = end - start;
    out.push({ start: t, end: t + dur, text: cap });
    t += dur;
  }
  return out;
}

/**
 * Trim parts → concat → optional ASS burn-in → 9:16 fit+blur.
 *
 * @param {{
 *   inputPath: string;
 *   outputPath: string;
 *   segments: Array<{ start: number; end: number; caption?: string }>;
 *   settings?: any;
 *   language: 'th'|'en';
 *   fontsDir: string;
 *   effects?: any[];
 *   signal?: AbortSignal;
 *   onProgress?: (p: { phase: string; percent?: number | null }) => void;
 * }} opts
 */
async function exportAiReelJob(opts) {
  const inputPath = path.resolve(opts.inputPath);
  const outputPath = path.resolve(opts.outputPath);
  const segments = Array.isArray(opts.segments) ? opts.segments : [];
  const language = opts.language === 'th' ? 'th' : 'en';
  const fontsDir = path.resolve(opts.fontsDir);
  const encode = normalizeEncodeSettings(opts.settings);
  const effects = Array.isArray(opts.effects) ? opts.effects : [];

  if (!fs.existsSync(inputPath)) {
    const err = new Error('Input file not found');
    err.code = 'ENOENT';
    throw err;
  }
  if (segments.length === 0) {
    throw new Error('No segments');
  }
  if (!fs.existsSync(fontsDir)) {
    throw new Error('Fonts directory not found');
  }

  const id = crypto.randomBytes(10).toString('hex');
  const workDir = path.join(os.tmpdir(), `video-editor-reel-${id}`);
  fs.mkdirSync(workDir, { recursive: true });

  const mergedPath = path.join(workDir, 'merged.mp4');
  const assPath = path.join(workDir, 'subs.ass');

  const partOutputs = [];
  let cancelLast = () => {};

  const abortTrim = () => {
    try {
      cancelLast();
    } catch (_) {
      /* ignore */
    }
  };
  if (opts.signal) {
    opts.signal.addEventListener('abort', abortTrim, { passive: true });
  }

  try {
    const total = segments.length;
    for (let i = 0; i < total; i += 1) {
      if (opts.signal?.aborted) throw new Error('Cancelled');
      const seg = segments[i];
      const tmpOut = path.join(workDir, `part-${String(i).padStart(4, '0')}.mp4`);
      partOutputs.push(tmpOut);
      const { promise, cancel } = trimVideoJob(
        {
          inputPath,
          outputPath: tmpOut,
          start: seg.start,
          end: seg.end,
          settings: { ...(opts.settings ?? {}), fastCopy: false },
          effects,
        },
        {
          onProgress: (p) => {
            const partPct = typeof p?.percent === 'number' ? p.percent : 0;
            const overall = ((i + partPct / 100) / total) * 55;
            opts.onProgress?.({ phase: 'reel:trim', percent: overall });
          },
        },
      );
      cancelLast = cancel;
      await promise;
    }

    if (opts.signal?.aborted) throw new Error('Cancelled');
    opts.onProgress?.({ phase: 'reel:concat', percent: 60 });
    await concatPartsToOutput({ parts: partOutputs, outputPath: mergedPath, settings: opts.settings });

    const subSegs = buildSubtitleSegmentsForConcat(segments);
    let assDiskPath = null;
    if (subSegs.length > 0) {
      const body = buildAssLinePop({ language, segments: subSegs });
      fs.writeFileSync(assPath, body, 'utf8');
      assDiskPath = assPath;
    }

    if (opts.signal?.aborted) throw new Error('Cancelled');
    opts.onProgress?.({ phase: 'reel:encode', percent: 65 });

    const graph = buildReelSubtitlesFilter({
      assPath: assDiskPath,
      fontsDir,
    });

    const args = [
      '-y',
      '-i',
      mergedPath,
      '-filter_complex',
      graph.filterComplex,
      '-map',
      `[${graph.videoOutLabel}]`,
      '-map',
      '0:a?',
      '-c:v',
      'libx264',
      '-preset',
      encode.preset,
      '-crf',
      String(encode.crf),
      '-c:a',
      'aac',
      '-b:a',
      encode.audioBitrate,
      '-movflags',
      '+faststart',
      outputPath,
    ];

    await runFfmpegSpawn(args, {
      signal: opts.signal,
      onProgress: () => {
        opts.onProgress?.({ phase: 'reel:encode', percent: 75 });
      },
    });

    opts.onProgress?.({ phase: 'done', percent: 100 });
    return { outputPath };
  } catch (e) {
    abortTrim();
    throw e;
  } finally {
    if (opts.signal) {
      opts.signal.removeEventListener('abort', abortTrim);
    }
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch (_) {
      /* ignore */
    }
  }
}

module.exports = { exportAiReelJob, buildSubtitleSegmentsForConcat };
