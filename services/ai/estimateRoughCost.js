/** USD per 1M tokens (order-of-magnitude; adjust with provider pricing). */
const GPT_4O_MINI_IN_PER_1M = 0.15;
const GPT_4O_MINI_OUT_PER_1M = 0.6;
const WHISPER_PER_MIN = 0.006;

/**
 * @param {{ durationSec: number; transcriptChars?: number }} opts
 */
function estimateRoughCostUsd(opts) {
  const durationSec = Math.max(0, Number(opts.durationSec) || 0);
  const whisperUsd = (durationSec / 60) * WHISPER_PER_MIN;

  const chars = Math.max(0, Number(opts.transcriptChars) || 0);
  const estTokensIn = Math.max(800, Math.floor(chars / 4) + 1200);
  const estTokensOut = 400;
  const llmUsd =
    (estTokensIn / 1_000_000) * GPT_4O_MINI_IN_PER_1M + (estTokensOut / 1_000_000) * GPT_4O_MINI_OUT_PER_1M;

  return {
    whisperUsd,
    llmUsd,
    totalUsd: whisperUsd + llmUsd,
    note: 'Rough estimate before transcription; actual cost depends on transcript length and model pricing.',
  };
}

/**
 * @param {{ durationSec: number }} opts
 */
function estimateRoughCostUsdOllamaLocal(opts) {
  const durationSec = Math.max(0, Number(opts.durationSec) || 0);
  const whisperUsd = (durationSec / 60) * WHISPER_PER_MIN; // transcription still cloud if you keep Whisper
  return {
    whisperUsd,
    llmUsd: 0,
    totalUsd: whisperUsd,
    note: 'LLM via local Ollama has no per-call API cost. (Compute costs not included.)',
  };
}

module.exports = { estimateRoughCostUsd, estimateRoughCostUsdOllamaLocal, WHISPER_PER_MIN };
