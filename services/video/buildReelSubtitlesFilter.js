/**
 * Escape paths for ffmpeg filter arguments (Windows-safe).
 * @param {string} p
 */
function escapeFilterPath(p) {
  return String(p)
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

/**
 * 9:16 (1080x1920) “fit frame + blurred background”, optional ASS burn-in.
 * @param {{ assPath?: string | null; fontsDir?: string | null }} opts
 * @returns {{ filterComplex: string; videoOutLabel: string }}
 */
function buildReelSubtitlesFilter(opts) {
  const assPath = typeof opts.assPath === 'string' && opts.assPath.trim() ? opts.assPath.trim() : null;
  const fontsDir = typeof opts.fontsDir === 'string' && opts.fontsDir.trim() ? opts.fontsDir.trim() : null;

  const reel = [
    '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,',
    'boxblur=luma_radius=20:luma_power=1',
    '[bg];',
    '[0:v]scale=1080:1920:force_original_aspect_ratio=decrease[fg];',
    '[bg][fg]overlay=(W-w)/2:(H-h)/2[vl]',
  ].join('');

  if (!assPath) {
    return { filterComplex: reel, videoOutLabel: 'vl' };
  }

  const escAss = escapeFilterPath(assPath);
  const subOpts = fontsDir ? `subtitles='${escAss}':fontsdir='${escapeFilterPath(fontsDir)}'` : `subtitles='${escAss}'`;

  return {
    filterComplex: `${reel};[vl]${subOpts}[vout]`,
    videoOutLabel: 'vout',
  };
}

module.exports = { buildReelSubtitlesFilter, escapeFilterPath };
