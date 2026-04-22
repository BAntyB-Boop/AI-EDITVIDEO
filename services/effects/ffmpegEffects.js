const path = require('path');

function escapeFilterPath(p) {
  const normalized = path.resolve(p).replace(/\\/g, '/');
  return normalized.replace(/'/g, "'\\''");
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function toNumber(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * @param {any[]} effects
 * @returns {{ video: string[], audio: string[], requiresReencode: boolean }}
 */
function buildFfmpegFilters(effects) {
  const list = Array.isArray(effects) ? effects : [];
  const enabled = list.filter((e) => e && e.enabled !== false);

  const video = [];
  const audio = [];
  let requiresReencode = false;

  for (const e of enabled) {
    const type = e.type;
    const p = e.params || {};

    if (type === 'color.eq') {
      // brightness [-1..1], contrast [0..2], saturation [0..3]
      const brightness = clamp(toNumber(p.brightness, 0), -1, 1);
      const contrast = clamp(toNumber(p.contrast, 1), 0, 2);
      const saturation = clamp(toNumber(p.saturation, 1), 0, 3);
      video.push(`eq=brightness=${brightness}:contrast=${contrast}:saturation=${saturation}`);
      requiresReencode = true;
      continue;
    }

    if (type === 'color.hue') {
      // degrees [-180..180]
      const degrees = clamp(toNumber(p.degrees, 0), -180, 180);
      video.push(`hue=h=${degrees}`);
      requiresReencode = true;
      continue;
    }

    if (type === 'color.lut3d') {
      const lutPath = typeof p.path === 'string' ? p.path : '';
      if (lutPath) {
        video.push(`lut3d=file='${escapeFilterPath(lutPath)}'`);
        requiresReencode = true;
      }
      continue;
    }

    if (type === 'stylize.blur') {
      // sigma [0..50]
      const sigma = clamp(toNumber(p.sigma, 1.5), 0, 50);
      if (sigma > 0) {
        video.push(`gblur=sigma=${sigma}`);
        requiresReencode = true;
      }
      continue;
    }

    if (type === 'stylize.sharpen') {
      // unsharp luma_msize_x/y odd; keep fixed kernel, adjustable amount
      const amount = clamp(toNumber(p.amount, 0.8), 0, 5);
      if (amount > 0) {
        video.push(`unsharp=5:5:${amount}:5:5:0`);
        requiresReencode = true;
      }
      continue;
    }

    if (type === 'stylize.vignette') {
      const angle = clamp(toNumber(p.angle, 0), 0, 6.283);
      const evalMode = 'frame';
      video.push(`vignette=angle=${angle}:eval=${evalMode}`);
      requiresReencode = true;
      continue;
    }

    if (type === 'transform.crop') {
      // width/height can be numbers or expressions; keep simple numeric clamp
      const w = toNumber(p.w, null);
      const h = toNumber(p.h, null);
      const x = toNumber(p.x, 0);
      const y = toNumber(p.y, 0);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        video.push(`crop=${Math.floor(w)}:${Math.floor(h)}:${Math.floor(x)}:${Math.floor(y)}`);
        requiresReencode = true;
      }
      continue;
    }

    if (type === 'transform.scale') {
      const w = toNumber(p.w, null);
      const h = toNumber(p.h, null);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        video.push(`scale=${Math.floor(w)}:${Math.floor(h)}`);
        requiresReencode = true;
      }
      continue;
    }

    if (type === 'transform.rotate90') {
      const dir = p.dir === 'ccw' ? 'ccw' : 'cw';
      video.push(dir === 'ccw' ? 'transpose=2' : 'transpose=1');
      requiresReencode = true;
      continue;
    }

    if (type === 'audio.volume') {
      const gain = clamp(toNumber(p.gain, 1), 0, 10);
      audio.push(`volume=${gain}`);
      requiresReencode = true;
      continue;
    }

    if (type === 'audio.loudnorm') {
      audio.push('loudnorm');
      requiresReencode = true;
      continue;
    }

    if (type === 'audio.fade') {
      // fade in/out seconds
      const fadeIn = clamp(toNumber(p.fadeIn, 0), 0, 60);
      const fadeOut = clamp(toNumber(p.fadeOut, 0), 0, 60);
      if (fadeIn > 0) audio.push(`afade=t=in:st=0:d=${fadeIn}`);
      // fade out needs duration; leave to UI to set at export time later
      if (fadeOut > 0) audio.push(`afade=t=out:d=${fadeOut}`);
      requiresReencode = true;
      continue;
    }
  }

  return { video, audio, requiresReencode };
}

module.exports = { buildFfmpegFilters };

