const fs = require('fs');
const path = require('path');
const { runFfmpegSpawn } = require('./runFfmpegSpawn.js');

/**
 * Extract mono 16 kHz WAV for cloud transcription.
 * @param {{ inputPath: string; outputWavPath: string; signal?: AbortSignal }} opts
 */
async function extractAudioWav16kMono(opts) {
  const inputPath = path.resolve(opts.inputPath);
  const outputWavPath = path.resolve(opts.outputWavPath);
  if (!fs.existsSync(inputPath)) {
    const err = new Error('Input file not found');
    err.code = 'ENOENT';
    throw err;
  }
  fs.mkdirSync(path.dirname(outputWavPath), { recursive: true });
  const args = [
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    outputWavPath,
  ];
  await runFfmpegSpawn(args, { signal: opts.signal });
}

module.exports = { extractAudioWav16kMono };
