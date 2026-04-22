const { spawnSync } = require('child_process');
const { getFfmpegBin } = require('./runFfmpegSpawn.js');

function probeMediaDurationSeconds(inputPath) {
  const bin = getFfmpegBin();
  const r = spawnSync(bin, ['-hide_banner', '-i', inputPath], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });
  const text = `${r.stderr || ''}\n${r.stdout || ''}`;
  const m = text.match(/Duration:\s(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || !Number.isFinite(s)) return 0;
  return h * 3600 + min * 60 + s;
}

module.exports = { probeMediaDurationSeconds };
