import { useCallback, useEffect, useMemo, useState } from 'react';
import { requestAiEstimateRough, requestAiGetSettings, requestAiSetSettings } from '../api.js';

function formatUsd(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '—';
  if (x < 0.01) return `< $0.01`;
  return `~$${x.toFixed(2)}`;
}

/**
 * @param {{
 *   hasVideo: boolean;
 *   duration: number;
 *   sourcePath: string | null;
 *   busy: boolean;
 *   onGenerate: (opts: {
 *     provider: 'openai' | 'ollama';
 *     language: 'th' | 'en';
 *     apiBaseUrl?: string;
 *     highlightsModel?: string;
 *     ollamaBaseUrl?: string;
 *     ollamaHighlightsModel?: string;
 *     maxHighlights: number;
 *     maxTotalHighlightSec: number;
 *     maxPerHighlightSec: number;
 *   }) => Promise<void>;
 *   onExportReel: (opts: { language: 'th' | 'en' }) => Promise<void>;
 *   canExportAiReel: boolean;
 * }} props
 */
export default function AiReelPanel({
  hasVideo,
  duration,
  sourcePath,
  busy,
  onGenerate,
  onExportReel,
  canExportAiReel,
}) {
  const [loaded, setLoaded] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [provider, setProvider] = useState('openai'); // 'openai' | 'ollama'
  const [apiBaseUrl, setApiBaseUrl] = useState('https://api.openai.com');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('http://localhost:11434');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState('');
  const [subtitleLanguage, setSubtitleLanguage] = useState('en');
  const [highlightsModel, setHighlightsModel] = useState('gpt-4o-mini');
  const [ollamaHighlightsModel, setOllamaHighlightsModel] = useState('llama3.1:8b');
  const [maxHighlights, setMaxHighlights] = useState(8);
  const [maxTotalHighlightSec, setMaxTotalHighlightSec] = useState(60);
  const [maxPerHighlightSec, setMaxPerHighlightSec] = useState(15);
  const [estimate, setEstimate] = useState(null);

  const reload = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.getAiSettings) return;
    const r = await requestAiGetSettings();
    const s = r?.settings;
    if (!s) return;
    setAiEnabled(Boolean(s.aiEnabled));
    setProvider(s.provider === 'ollama' ? 'ollama' : 'openai');
    setApiBaseUrl(typeof s.apiBaseUrl === 'string' ? s.apiBaseUrl : 'https://api.openai.com');
    setOllamaBaseUrl(typeof s.ollamaBaseUrl === 'string' ? s.ollamaBaseUrl : 'http://localhost:11434');
    setHasApiKey(Boolean(s.hasApiKey));
    setApiKeyMasked(typeof s.apiKeyMasked === 'string' ? s.apiKeyMasked : '');
    setSubtitleLanguage(s.subtitleLanguage === 'th' ? 'th' : 'en');
    setHighlightsModel(typeof s.highlightsModel === 'string' ? s.highlightsModel : 'gpt-4o-mini');
    setOllamaHighlightsModel(typeof s.ollamaHighlightsModel === 'string' ? s.ollamaHighlightsModel : 'llama3.1:8b');
    setMaxHighlights(Number.isFinite(Number(s.maxHighlights)) ? Number(s.maxHighlights) : 8);
    setMaxTotalHighlightSec(Number.isFinite(Number(s.maxTotalHighlightSec)) ? Number(s.maxTotalHighlightSec) : 60);
    setMaxPerHighlightSec(Number.isFinite(Number(s.maxPerHighlightSec)) ? Number(s.maxPerHighlightSec) : 15);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.estimateAiRough) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await requestAiEstimateRough({
          provider,
          durationSec: duration,
          transcriptChars: Math.max(0, Math.floor(duration * 18)),
        });
        if (!cancelled) setEstimate(r?.estimate ?? null);
      } catch {
        if (!cancelled) setEstimate(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [duration, provider]);

  const persistLimits = useCallback(async () => {
    await requestAiSetSettings({
      aiEnabled,
      provider,
      apiBaseUrl,
      ollamaBaseUrl,
      subtitleLanguage,
      highlightsModel,
      ollamaHighlightsModel,
      maxHighlights,
      maxTotalHighlightSec,
      maxPerHighlightSec,
    });
  }, [
    aiEnabled,
    provider,
    apiBaseUrl,
    ollamaBaseUrl,
    highlightsModel,
    ollamaHighlightsModel,
    maxHighlights,
    maxPerHighlightSec,
    maxTotalHighlightSec,
    subtitleLanguage,
  ]);

  const onSaveKey = useCallback(async () => {
    const v = apiKeyDraft.trim();
    if (!v) return;
    await requestAiSetSettings({ openaiApiKey: v });
    setApiKeyDraft('');
    await reload();
  }, [apiKeyDraft, reload]);

  const onClearKey = useCallback(async () => {
    await requestAiSetSettings({ clearApiKey: true });
    await reload();
  }, [reload]);

  const costLine = useMemo(() => {
    if (!estimate) return 'Rough cost: —';
    return `Rough cost: ${formatUsd(estimate.totalUsd)} (Whisper ${formatUsd(estimate.whisperUsd)} + model ${formatUsd(
      estimate.llmUsd
    )})`;
  }, [estimate]);

  const canAi = Boolean(window.electronAPI?.generateAiHighlights);

  return (
    <fieldset className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <legend className="px-1 text-xs font-medium text-slate-400">AI reel (9:16 + subs)</legend>

      {!canAi ? (
        <p className="text-xs text-slate-500">Run the desktop app to enable cloud AI controls.</p>
      ) : !loaded ? (
        <p className="text-xs text-slate-500">Loading AI settings…</p>
      ) : (
        <>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={aiEnabled}
              disabled={busy}
              onChange={async (e) => {
                const next = e.target.checked;
                setAiEnabled(next);
                await requestAiSetSettings({ aiEnabled: next });
              }}
              className="h-4 w-4 accent-indigo-500"
            />
            Enable AI
          </label>

          <label className="block text-xs text-slate-500">
            Provider
            <select
              value={provider}
              disabled={busy}
              onChange={async (e) => {
                const v = e.target.value === 'ollama' ? 'ollama' : 'openai';
                setProvider(v);
                await requestAiSetSettings({ provider: v });
              }}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            >
              <option value="openai">OpenAI / cloud (highlights)</option>
              <option value="ollama">Ollama (local highlights)</option>
            </select>
          </label>

          {provider === 'openai' ? (
          <label className="block text-xs text-slate-500">
            API base URL
            <input
              type="text"
              value={apiBaseUrl}
              disabled={busy}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              onBlur={() => void persistLimits()}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            />
          </label>
          ) : (
            <label className="block text-xs text-slate-500">
              Ollama base URL
              <input
                type="text"
                value={ollamaBaseUrl}
                disabled={busy}
                onChange={(e) => setOllamaBaseUrl(e.target.value)}
                onBlur={() => void persistLimits()}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              />
            </label>
          )}

          {provider === 'openai' ? (
          <div className="grid grid-cols-1 gap-2">
            <label className="block text-xs text-slate-500">
              OpenAI API key {hasApiKey ? <span className="text-slate-400">(saved: {apiKeyMasked})</span> : null}
              <input
                type="password"
                value={apiKeyDraft}
                disabled={busy}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder={hasApiKey ? 'Enter a new key to replace' : 'sk-…'}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !apiKeyDraft.trim()}
                onClick={() => void onSaveKey()}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 hover:bg-slate-800 disabled:opacity-40"
              >
                Save key
              </button>
              <button
                type="button"
                disabled={busy || !hasApiKey}
                onClick={() => void onClearKey()}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-rose-200 hover:bg-rose-950/30 disabled:opacity-40"
              >
                Clear key
              </button>
            </div>
          </div>
          ) : (
            <p className="text-xs text-slate-500">Ollama runs locally; no API key needed for highlights.</p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-slate-500">
              Subtitle language
              <select
                value={subtitleLanguage}
                disabled={busy}
                onChange={async (e) => {
                  const v = e.target.value === 'th' ? 'th' : 'en';
                  setSubtitleLanguage(v);
                  await requestAiSetSettings({ subtitleLanguage: v });
                }}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              >
                <option value="en">English</option>
                <option value="th">Thai</option>
              </select>
            </label>
            <label className="block text-xs text-slate-500">
              Highlights model
              {provider === 'openai' ? (
                <input
                  type="text"
                  value={highlightsModel}
                  disabled={busy}
                  onChange={(e) => setHighlightsModel(e.target.value)}
                  onBlur={() => void persistLimits()}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                />
              ) : (
                <input
                  type="text"
                  value={ollamaHighlightsModel}
                  disabled={busy}
                  onChange={(e) => setOllamaHighlightsModel(e.target.value)}
                  onBlur={() => void persistLimits()}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                />
              )}
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block text-xs text-slate-500">
              Max clips
              <input
                type="number"
                min={1}
                max={40}
                step={1}
                value={maxHighlights}
                disabled={busy}
                onChange={(e) => setMaxHighlights(Number(e.target.value))}
                onBlur={() => void persistLimits()}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              />
            </label>
            <label className="block text-xs text-slate-500">
              Max total (s)
              <input
                type="number"
                min={5}
                max={600}
                step={1}
                value={maxTotalHighlightSec}
                disabled={busy}
                onChange={(e) => setMaxTotalHighlightSec(Number(e.target.value))}
                onBlur={() => void persistLimits()}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              />
            </label>
            <label className="block text-xs text-slate-500">
              Max / clip (s)
              <input
                type="number"
                min={1}
                max={120}
                step={1}
                value={maxPerHighlightSec}
                disabled={busy}
                onChange={(e) => setMaxPerHighlightSec(Number(e.target.value))}
                onBlur={() => void persistLimits()}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              />
            </label>
          </div>

          <p className="text-xs text-slate-500">{costLine}</p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={!hasVideo || !sourcePath || busy || !aiEnabled || (provider === 'openai' && !hasApiKey)}
              onClick={() =>
                void onGenerate({
                  provider,
                  language: subtitleLanguage,
                  apiBaseUrl,
                  highlightsModel,
                  ollamaBaseUrl,
                  ollamaHighlightsModel,
                  maxHighlights,
                  maxTotalHighlightSec,
                  maxPerHighlightSec,
                })
              }
              className="rounded-md bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Generate AI segments
            </button>
            <button
              type="button"
              disabled={!hasVideo || !sourcePath || busy || !canExportAiReel}
              onClick={() => void onExportReel({ language: subtitleLanguage })}
              className="rounded-md bg-fuchsia-800 px-3 py-2 text-sm font-medium text-white hover:bg-fuchsia-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Export AI reel (9:16 + subs)
            </button>
            <p className="text-[11px] leading-snug text-slate-500">
              Uses bundled Noto fonts for ASS burn-in. Export applies segment order (top → bottom) and optional captions
              on the concatenated timeline.
            </p>
          </div>
        </>
      )}
    </fieldset>
  );
}
