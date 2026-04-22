const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const { buildFfmpegFilters } = require('./effects/ffmpegEffects.js');

if (process.env.FFMPEG_PATH) {
  ffmpeg.setFfmpegPath(process.env.FFMPEG_PATH);
}
if (process.env.FFPROBE_PATH) {
  ffmpeg.setFfprobePath(process.env.FFPROBE_PATH);
}

function resolveExistingInput(inputPath) {
  const abs = path.resolve(inputPath);
  if (!fs.existsSync(abs)) {
    const err = new Error('Input file not found');
    err.code = 'ENOENT';
    throw err;
  }
  return abs;
}

function normalizeSettings(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const preset = typeof s.preset === 'string' && s.preset.trim() ? s.preset.trim() : 'veryfast';
  const crf = Number.isFinite(Number(s.crf)) ? Number(s.crf) : 23;
  const audioBitrate = typeof s.audioBitrate === 'string' && s.audioBitrate.trim() ? s.audioBitrate.trim() : '192k';
  const fastCopy = Boolean(s.fastCopy);
  return { preset, crf, audioBitrate, fastCopy };
}

function ffmpegError(err, stderr) {
  const detail = (stderr && String(stderr).trim()) || err.message;
  return new Error(`ffmpeg: ${detail}`);
}

/**
 * Attempt a stream-copy trim (fast) and fall back to re-encode if it fails.
 * This is best-effort; keyframe boundaries may affect accuracy.
 *
 * @param {{ inputPath: string; outputPath: string; start: number; end: number; settings?: any }} opts
 * @param {{ onProgress?: (p: { percent?: number; timemark?: string }) => void }} hooks
 * @returns {{ promise: Promise<{ outputPath: string }>, cancel: () => void }}
 */
function trimVideoJob(opts, hooks = {}) {
  const { inputPath, outputPath, start, end } = opts;
  const inPath = resolveExistingInput(inputPath);
  const outPath = path.resolve(outputPath);
  const ss = Number(start);
  const to = Number(end);
  if (!Number.isFinite(ss) || !Number.isFinite(to) || ss < 0 || to <= ss) {
    return { promise: Promise.reject(new Error('Invalid start/end times')), cancel: () => {} };
  }

  const settings = normalizeSettings(opts.settings);
  const effects = buildFfmpegFilters(opts.effects);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  let cmd = null;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    try {
      cmd?.kill('SIGKILL');
    } catch (_) {
      /* ignore */
    }
  };

  const runEncode = () =>
    new Promise((resolve, reject) => {
      cmd = ffmpeg(inPath)
        .outputOptions([`-ss ${ss}`, `-to ${to}`])
        .videoCodec('libx264')
        .audioCodec('aac')
        .audioBitrate(settings.audioBitrate)
        .outputOptions(['-preset', settings.preset, '-crf', String(settings.crf), '-movflags', '+faststart'])
        .videoFilters(effects.video)
        .audioFilters(effects.audio)
        .on('progress', (p) => hooks.onProgress?.(p))
        .on('end', () => resolve({ outputPath: outPath }))
        .on('error', (err, _stdout, stderr) => reject(ffmpegError(err, stderr)))
        .save(outPath);
    });

  const runCopy = () =>
    new Promise((resolve, reject) => {
      cmd = ffmpeg(inPath)
        .outputOptions([`-ss ${ss}`, `-to ${to}`, '-c copy', '-movflags +faststart'])
        .on('progress', (p) => hooks.onProgress?.(p))
        .on('end', () => resolve({ outputPath: outPath }))
        .on('error', (err, _stdout, stderr) => reject(ffmpegError(err, stderr)))
        .save(outPath);
    });

  const promise = (async () => {
    // If any effects are enabled, stream-copy is not possible.
    if (!effects.requiresReencode && settings.fastCopy) {
      try {
        return await runCopy();
      } catch (e) {
        if (cancelled) throw e;
        try {
          if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
        } catch (_) {
          /* ignore */
        }
        return await runEncode();
      }
    }
    return await runEncode();
  })();

  return { promise, cancel };
}

/**
 * Trim video using ffmpeg with -ss / -to on the output (after input) for predictable bounds.
 * Re-encodes with H.264/AAC so cuts work even when stream copy would fail on non-keyframes.
 *
 * @param {{ inputPath: string; outputPath: string; start: number; end: number }} opts
 * @returns {Promise<{ outputPath: string }>}
 */
function trimVideo(opts) {
  const job = trimVideoJob(opts);
  return job.promise;
}

/** Line for ffmpeg concat demuxer list file. */
function concatDemuxerLine(filePath) {
  const normalized = path.resolve(filePath).replace(/\\/g, '/');
  const escaped = normalized.replace(/'/g, "'\\''");
  return `file '${escaped}'`;
}

/**
 * Concat pre-encoded parts using concat demuxer (-f concat).
 * @param {string} listPath
 * @param {string} outputPath
 * @param {{ reencode: boolean }} opts
 */
function concatFromListFile(listPath, outputPath, opts = {}) {
  const reencode = Boolean(opts.reencode);
  return new Promise((resolve, reject) => {
    let cmd = ffmpeg(listPath).inputOptions(['-f', 'concat', '-safe', '0']);
    if (reencode) {
      const settings = normalizeSettings(opts.settings);
      cmd = cmd
        .videoCodec('libx264')
        .audioCodec('aac')
        .audioBitrate(settings.audioBitrate)
        .outputOptions([
          '-preset',
          settings.preset,
          '-crf',
          String(settings.crf),
          '-movflags',
          '+faststart',
        ]);
    } else {
      cmd = cmd.outputOptions(['-c', 'copy', '-movflags', '+faststart']);
    }
    cmd
      .on('end', () => resolve())
      .on('error', (err, _stdout, stderr) => {
        const detail = (stderr && String(stderr).trim()) || err.message;
        reject(new Error(detail));
      })
      .save(outputPath);
  });
}

/**
 * Concatenate already-produced parts in the given order into a final output.
 *
 * @param {{ parts: string[]; outputPath: string; settings?: any }} opts
 * @returns {Promise<{ outputPath: string }>} 
 */
async function concatPartsToOutput(opts) {
  const parts = Array.isArray(opts.parts) ? opts.parts : [];
  const outFinal = path.resolve(opts.outputPath);
  if (parts.length === 0) throw new Error('No parts to concat');
  for (const p of parts) resolveExistingInput(p);

  fs.mkdirSync(path.dirname(outFinal), { recursive: true });

  const id = crypto.randomBytes(12).toString('hex');
  const workDir = path.join(os.tmpdir(), `video-editor-concat-${id}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const listPath = path.join(workDir, 'concat.txt');
    const body = `${parts.map((p) => concatDemuxerLine(p)).join('\n')}\n`;
    fs.writeFileSync(listPath, body, 'utf8');

    try {
      await concatFromListFile(listPath, outFinal, { reencode: false });
    } catch (e1) {
      if (fs.existsSync(outFinal)) {
        try {
          fs.unlinkSync(outFinal);
        } catch (_) {
          /* ignore */
        }
      }
      await concatFromListFile(listPath, outFinal, { reencode: true, settings: opts.settings });
    }

    return { outputPath: outFinal };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch (_) {
      /* ignore */
    }
  }
}

/**
 * Render a short preview clip around a time range with effects applied.
 *
 * @param {{ inputPath: string; start: number; end: number; effects?: any[]; settings?: any }} opts
 * @returns {Promise<{ outputPath: string }>}
 */
async function renderPreviewClip(opts) {
  const inPath = resolveExistingInput(opts.inputPath);
  const start = Number(opts.start);
  const end = Number(opts.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    throw new Error('Invalid preview range');
  }

  const id = crypto.randomBytes(12).toString('hex');
  const outPath = path.join(os.tmpdir(), `video-editor-preview-${id}.mp4`);
  const { promise } = trimVideoJob({
    inputPath: inPath,
    outputPath: outPath,
    start,
    end,
    settings: { ...(opts.settings || {}), fastCopy: false },
    effects: opts.effects || [],
  });
  return await promise;
}

/**
 * Merge ordered segments from one source file: trim each to temp MP4, then concat.
 *
 * @param {{ inputPath: string; outputPath: string; segments: Array<{ start: number, end: number }> }} opts
 * @returns {Promise<{ outputPath: string }>}
 */
async function mergeSegmentsFromOneFile(opts) {
  const { inputPath, outputPath, segments } = opts;
  resolveExistingInput(inputPath);
  const outFinal = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(outFinal), { recursive: true });
  const settings = normalizeSettings(opts.settings);
  const effects = Array.isArray(opts.effects) ? opts.effects : [];

  const id = crypto.randomBytes(12).toString('hex');
  const workDir = path.join(os.tmpdir(), `video-editor-merge-${id}`);
  fs.mkdirSync(workDir, { recursive: true });
  const tempParts = [];

  try {
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      const part = path.join(workDir, `part-${String(i).padStart(4, '0')}.mp4`);
      tempParts.push(part);
      await trimVideo({
        inputPath,
        outputPath: part,
        start: seg.start,
        end: seg.end,
        settings: { ...settings, fastCopy: false },
        effects,
      });
    }

    const listPath = path.join(workDir, 'concat.txt');
    const body = `${tempParts.map((p) => concatDemuxerLine(p)).join('\n')}\n`;
    fs.writeFileSync(listPath, body, 'utf8');

    try {
      await concatFromListFile(listPath, outFinal, { reencode: false });
    } catch (e1) {
      if (fs.existsSync(outFinal)) {
        try {
          fs.unlinkSync(outFinal);
        } catch (_) {
          /* ignore */
        }
      }
      await concatFromListFile(listPath, outFinal, { reencode: true, settings: opts.settings });
    }

    return { outputPath: outFinal };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch (_) {
      /* ignore */
    }
  }
}

module.exports = {
  trimVideo,
  trimVideoJob,
  mergeSegmentsFromOneFile,
  concatPartsToOutput,
  renderPreviewClip,
};
