const path = require('path');
const fs = require('fs');
const { runFfmpegSpawn } = require('../runFfmpegSpawn.js');

function normalizeEncodeSettings(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const preset = typeof s.preset === 'string' && s.preset.trim() ? s.preset.trim() : 'veryfast';
  const crf = Number.isFinite(Number(s.crf)) ? Number(s.crf) : 23;
  const audioBitrate = typeof s.audioBitrate === 'string' && s.audioBitrate.trim() ? s.audioBitrate.trim() : '192k';
  const width = Number.isFinite(Number(s.width)) ? Number(s.width) : 1280;
  const height = Number.isFinite(Number(s.height)) ? Number(s.height) : 720;
  const fps = Number.isFinite(Number(s.fps)) ? Number(s.fps) : 30;
  return { preset, crf, audioBitrate, width, height, fps };
}

function escExpr(s) {
  return String(s).replace(/'/g, "\\'");
}

/**
 * Basic multi-track renderer:
 * - Renders a base black background (width x height) for timeline.durationSec
 * - Each video item becomes an input, scaled to fit inside the canvas and overlayed at the center
 * - Audio items (from video/audio tracks) are delayed and mixed with amix
 *
 * @param {{
 *  outputPath: string;
 *  timeline: { durationSec: number; tracks: Array<{ type: 'video'|'audio'; items: Array<{ mediaPath: string; timelineStartSec: number; timelineEndSec: number; sourceInSec: number; sourceOutSec: number }> }> };
 *  settings?: any;
 *  signal?: AbortSignal;
 *  onProgress?: (p: { phase: string; percent?: number | null }) => void;
 * }} opts
 */
async function exportTimelineJob(opts) {
  const out = path.resolve(opts.outputPath);
  fs.mkdirSync(path.dirname(out), { recursive: true });

  const encode = normalizeEncodeSettings(opts.settings);
  const durationSec = Number(opts.timeline.durationSec);
  const tracks = Array.isArray(opts.timeline.tracks) ? opts.timeline.tracks : [];

  /** @type {Array<{ mediaPath: string; hasVideo: boolean; hasAudio: boolean; start: number; end: number; srcIn: number; srcOut: number; trackType: 'video'|'audio' }>} */
  const items = [];
  for (const tr of tracks) {
    const tType = tr.type === 'audio' ? 'audio' : 'video';
    for (const it of tr.items) {
      items.push({
        mediaPath: path.resolve(it.mediaPath),
        hasVideo: tType === 'video',
        hasAudio: true,
        start: Number(it.timelineStartSec),
        end: Number(it.timelineEndSec),
        srcIn: Number(it.sourceInSec),
        srcOut: Number(it.sourceOutSec),
        trackType: tType,
      });
    }
  }

  // Build ffmpeg inputs per item (simple, but duplicates reads).
  const inputArgs = [];
  for (const it of items) {
    if (!fs.existsSync(it.mediaPath)) {
      throw new Error(`Input file not found: ${it.mediaPath}`);
    }
    inputArgs.push('-ss', String(it.srcIn));
    inputArgs.push('-to', String(it.srcOut));
    inputArgs.push('-i', it.mediaPath);
  }

  // Build filtergraph.
  const fc = [];
  fc.push(
    `color=c=black:s=${encode.width}x${encode.height}:d=${durationSec},fps=${encode.fps}[basev]`
  );

  // Video overlays (in item order: track order then item order).
  let vLabel = 'basev';
  let vCount = 0;
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (it.trackType !== 'video') continue;
    const inV = `[${i}:v]`;
    const start = Math.max(0, it.start);
    const end = Math.min(durationSec, it.end);
    const fitScale = `scale=${encode.width}:${encode.height}:force_original_aspect_ratio=decrease`;
    const pad = `pad=${encode.width}:${encode.height}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
    const chain = `${inV}setpts=PTS-STARTPTS+${start}/TB,${fitScale},${pad},format=rgba[v${vCount}]`;
    fc.push(chain);
    fc.push(
      `[${vLabel}][v${vCount}]overlay=shortest=1:enable='between(t,${start},${end})'[vout${vCount}]`
    );
    vLabel = `vout${vCount}`;
    vCount += 1;
  }

  if (vCount === 0) {
    // No video items: still render a black video.
    vLabel = 'basev';
  }

  // Audio mix.
  const aLabels = [];
  let aCount = 0;
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    const start = Math.max(0, it.start);
    const dur = Math.max(0.001, it.end - it.start);
    const delayMs = Math.max(0, Math.round(start * 1000));
    // Use optional audio stream to avoid failures on silent inputs.
    const inA = `[${i}:a]`;
    const a = `${inA}atrim=0:${dur},asetpts=PTS-STARTPTS,adelay=${delayMs}|${delayMs}[a${aCount}]`;
    fc.push(a);
    aLabels.push(`[a${aCount}]`);
    aCount += 1;
  }
  let aOut = null;
  if (aLabels.length > 0) {
    const joined = aLabels.join('');
    fc.push(`${joined}amix=inputs=${aLabels.length}:duration=longest:dropout_transition=0[aout]`);
    aOut = 'aout';
  }

  const filterComplex = fc.join(';');

  const args = [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterComplex,
    '-map',
    `[${vLabel}]`,
  ];
  if (aOut) {
    args.push('-map', `[${aOut}]`);
  } else {
    args.push('-an');
  }
  args.push(
    '-c:v',
    'libx264',
    '-preset',
    encode.preset,
    '-crf',
    String(encode.crf),
    '-r',
    String(encode.fps),
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart'
  );
  if (aOut) {
    args.push('-c:a', 'aac', '-b:a', encode.audioBitrate);
  }
  args.push(out);

  opts.onProgress?.({ phase: 'timeline:encode', percent: 5 });
  await runFfmpegSpawn(args, {
    signal: opts.signal,
    onProgress: () => {
      // coarse progress; true percent would require parsing timemark against duration
      opts.onProgress?.({ phase: 'timeline:encode', percent: 50 });
    },
  });
  opts.onProgress?.({ phase: 'done', percent: 100 });
  return { outputPath: out };
}

module.exports = { exportTimelineJob };

