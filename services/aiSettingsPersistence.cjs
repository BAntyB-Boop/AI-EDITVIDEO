const fs = require('fs');
const path = require('path');

const defaults = {
  aiEnabled: true,
  provider: 'openai', // 'openai' | 'ollama'
  apiBaseUrl: 'https://api.openai.com',
  ollamaBaseUrl: 'http://localhost:11434',
  transcriberModel: 'whisper-1',
  highlightsModel: 'gpt-4o-mini',
  ollamaHighlightsModel: 'llama3.1:8b',
  subtitleLanguage: 'en',
  maxHighlights: 8,
  maxTotalHighlightSec: 60,
  maxPerHighlightSec: 15,
  openaiApiKey: '',
};

function maskKey(key) {
  const s = String(key || '');
  if (!s) return '';
  if (s.length <= 8) return '********';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

/** @type {string | null} */
let cachedFile = null;

function getSettingsFilePath() {
  if (cachedFile) return cachedFile;
  try {
    const { app } = require('electron');
    const base = app.getPath('userData');
    cachedFile = path.join(base, 'ai-settings.json');
    return cachedFile;
  } catch {
    cachedFile = path.join(process.cwd(), '.ai-settings.local.json');
    return cachedFile;
  }
}

function readAll() {
  const fp = getSettingsFilePath();
  try {
    if (!fs.existsSync(fp)) {
      return { ...defaults };
    }
    const raw = fs.readFileSync(fp, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...defaults, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...defaults };
  }
}

function writeAll(data) {
  const fp = getSettingsFilePath();
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(data, null, 2), 'utf8');
}

function getAiSettingsSafe() {
  const s = readAll();
  const apiKey = typeof s.openaiApiKey === 'string' ? s.openaiApiKey : '';
  return {
    aiEnabled: Boolean(s.aiEnabled),
    provider: s.provider === 'ollama' ? 'ollama' : 'openai',
    apiBaseUrl: typeof s.apiBaseUrl === 'string' && s.apiBaseUrl.trim() ? s.apiBaseUrl.trim() : defaults.apiBaseUrl,
    ollamaBaseUrl:
      typeof s.ollamaBaseUrl === 'string' && s.ollamaBaseUrl.trim() ? s.ollamaBaseUrl.trim() : defaults.ollamaBaseUrl,
    transcriberModel:
      typeof s.transcriberModel === 'string' && s.transcriberModel.trim()
        ? s.transcriberModel.trim()
        : defaults.transcriberModel,
    highlightsModel:
      typeof s.highlightsModel === 'string' && s.highlightsModel.trim()
        ? s.highlightsModel.trim()
        : defaults.highlightsModel,
    ollamaHighlightsModel:
      typeof s.ollamaHighlightsModel === 'string' && s.ollamaHighlightsModel.trim()
        ? s.ollamaHighlightsModel.trim()
        : defaults.ollamaHighlightsModel,
    subtitleLanguage: s.subtitleLanguage === 'th' ? 'th' : 'en',
    maxHighlights: Number.isFinite(Number(s.maxHighlights)) ? Number(s.maxHighlights) : defaults.maxHighlights,
    maxTotalHighlightSec: Number.isFinite(Number(s.maxTotalHighlightSec))
      ? Number(s.maxTotalHighlightSec)
      : defaults.maxTotalHighlightSec,
    maxPerHighlightSec: Number.isFinite(Number(s.maxPerHighlightSec))
      ? Number(s.maxPerHighlightSec)
      : defaults.maxPerHighlightSec,
    hasApiKey: Boolean(apiKey.trim()),
    apiKeyMasked: apiKey.trim() ? maskKey(apiKey.trim()) : '',
  };
}

/**
 * @param {Record<string, unknown>} patch
 */
function setAiSettings(patch) {
  const cur = readAll();
  if (!patch || typeof patch !== 'object') {
    writeAll(cur);
    return getAiSettingsSafe();
  }

  const next = { ...cur };

  if ('provider' in patch && (patch.provider === 'openai' || patch.provider === 'ollama')) {
    next.provider = patch.provider;
  }
  if ('apiBaseUrl' in patch && typeof patch.apiBaseUrl === 'string' && patch.apiBaseUrl.trim()) {
    next.apiBaseUrl = patch.apiBaseUrl.trim().replace(/\/+$/, '');
  }
  if ('ollamaBaseUrl' in patch && typeof patch.ollamaBaseUrl === 'string' && patch.ollamaBaseUrl.trim()) {
    next.ollamaBaseUrl = patch.ollamaBaseUrl.trim().replace(/\/+$/, '');
  }
  if ('transcriberModel' in patch && typeof patch.transcriberModel === 'string' && patch.transcriberModel.trim()) {
    next.transcriberModel = patch.transcriberModel.trim();
  }
  if ('highlightsModel' in patch && typeof patch.highlightsModel === 'string' && patch.highlightsModel.trim()) {
    next.highlightsModel = patch.highlightsModel.trim();
  }
  if ('ollamaHighlightsModel' in patch && typeof patch.ollamaHighlightsModel === 'string' && patch.ollamaHighlightsModel.trim()) {
    next.ollamaHighlightsModel = patch.ollamaHighlightsModel.trim();
  }
  if ('subtitleLanguage' in patch && (patch.subtitleLanguage === 'th' || patch.subtitleLanguage === 'en')) {
    next.subtitleLanguage = patch.subtitleLanguage;
  }
  if ('maxHighlights' in patch && Number.isFinite(Number(patch.maxHighlights))) {
    next.maxHighlights = Math.max(1, Math.min(40, Math.floor(Number(patch.maxHighlights))));
  }
  if ('maxTotalHighlightSec' in patch && Number.isFinite(Number(patch.maxTotalHighlightSec))) {
    next.maxTotalHighlightSec = Math.max(5, Math.min(600, Number(patch.maxTotalHighlightSec)));
  }
  if ('maxPerHighlightSec' in patch && Number.isFinite(Number(patch.maxPerHighlightSec))) {
    next.maxPerHighlightSec = Math.max(1, Math.min(120, Number(patch.maxPerHighlightSec)));
  }
  if ('aiEnabled' in patch) {
    next.aiEnabled = Boolean(patch.aiEnabled);
  }
  if ('openaiApiKey' in patch && typeof patch.openaiApiKey === 'string') {
    const v = patch.openaiApiKey.trim();
    if (v.length > 0) {
      next.openaiApiKey = v;
    }
  }
  if ('clearApiKey' in patch && patch.clearApiKey === true) {
    next.openaiApiKey = '';
  }

  writeAll(next);
  return getAiSettingsSafe();
}

function getOpenAiApiKey() {
  const s = readAll();
  const k = s.openaiApiKey;
  return typeof k === 'string' ? k.trim() : '';
}

module.exports = {
  getAiSettingsSafe,
  setAiSettings,
  getOpenAiApiKey,
  defaults,
};
