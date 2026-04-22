const { spawn } = require('child_process');

function getFfmpegBin() {
  if (process.env.FFMPEG_PATH) {
    return process.env.FFMPEG_PATH;
  }
  try {
    const p = require('ffmpeg-static');
    if (typeof p === 'string' && p.length > 0) {
      return p;
    }
  } catch (_) {
    /* ignore */
  }
  return 'ffmpeg';
}

/**
 * @param {string[]} args
 * @param {{ onProgress?: (p: { timemark?: string }) => void; signal?: AbortSignal }} opts
 */
function runFfmpegSpawn(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const bin = getFfmpegBin();
    const child = spawn(bin, args, { windowsHide: true });
    let stderr = '';

    const onAbort = () => {
      try {
        child.kill('SIGKILL');
      } catch (_) {
        /* ignore */
      }
    };
    if (opts.signal) {
      if (opts.signal.aborted) {
        onAbort();
        reject(new Error('Aborted'));
        return;
      }
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stderr?.on('data', (d) => {
      const chunk = String(d);
      stderr += chunk;
      const m = chunk.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m && opts.onProgress) {
        const h = Number(m[1]);
        const min = Number(m[2]);
        const sec = Number(m[3]);
        if (Number.isFinite(h) && Number.isFinite(min) && Number.isFinite(sec)) {
          opts.onProgress({ timemark: `${h}:${min}:${sec}` });
        }
      }
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (opts.signal) {
        opts.signal.removeEventListener('abort', onAbort);
      }
      if (code === 0) {
        resolve();
        return;
      }
      const tail = stderr.trim().slice(-4000);
      reject(new Error(tail || `ffmpeg exited with code ${code}`));
    });
  });
}

module.exports = { runFfmpegSpawn, getFfmpegBin };
