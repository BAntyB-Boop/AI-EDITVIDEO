import { formatTime, formatTimeShort } from '../utils/timeFormat.js';
import EffectsPanel from './EffectsPanel.jsx';
import AiReelPanel from './AiReelPanel.jsx';

/**
 * @param {{
 *   duration: number;
 *   currentTime: number;
 *   startInput: string;
 *   endInput: string;
 *   onStartInput: (v: string) => void;
 *   onEndInput: (v: string) => void;
 *   onSetStartFromPlayhead: () => void;
 *   onSetEndFromPlayhead: () => void;
 *   onAddSegment: () => void;
 *   onCutClip: () => void;
 *   onExport: () => void;
 *   segments: Array<{ id: string; start: number; end: number; caption?: string }>;
 *   onSelectSegment?: (id: string) => void;
 *   onMoveSegment?: (id: string, dir: 'up' | 'down') => void;
 *   onDeleteSegment: (id: string) => void;
 *   onSaveProject?: () => void;
 *   onOpenProject?: () => void;
 *   settings: { crf: number; preset: string; audioBitrate: string; fastCopy: boolean };
 *   onSettingsChange: (next: { crf: number; preset: string; audioBitrate: string; fastCopy: boolean }) => void;
 *   effects: any[];
 *   onEffectsChange: (next: any[]) => void;
 *   onPickLutFile?: () => Promise<string | null>;
 *   canExportDisk: boolean;
 *   progress?: { jobId: string; percent: number | null; phase: string | null } | null;
 *   onCancel?: () => void;
 *   message: string | null;
 *   error: string | null;
 *   busy: boolean;
 *   hasVideo: boolean;
 *   sourcePath?: string | null;
 *   onGenerateAi?: (opts: any) => Promise<void>;
 *   onExportAiReel?: (opts: any) => Promise<void>;
 *   canExportAiReel?: boolean;
 * }} props
 */
export default function EditorSidebar({
  canExportDisk,
  progress = null,
  onCancel,
  onSelectSegment,
  onMoveSegment,
  onSaveProject,
  onOpenProject,
  settings,
  onSettingsChange,
  effects,
  onEffectsChange,
  onPickLutFile,
  duration,
  currentTime,
  startInput,
  endInput,
  onStartInput,
  onEndInput,
  onSetStartFromPlayhead,
  onSetEndFromPlayhead,
  onAddSegment,
  onCutClip,
  onExport,
  segments,
  onDeleteSegment,
  message,
  error,
  busy,
  hasVideo,
  sourcePath = null,
  onGenerateAi,
  onExportAiReel,
  canExportAiReel = false,
}) {
  return (
    <aside className="flex w-[380px] shrink-0 flex-col bg-slate-900/40">
      <div className="border-b border-slate-800 px-4 py-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Timeline</h2>
        <p className="mt-1 font-mono text-lg text-slate-100">
          {formatTime(currentTime)}
          <span className="text-slate-500"> / </span>
          <span className="text-slate-300">{formatTime(duration)}</span>
        </p>
        <p className="text-xs text-slate-500">Duration (short): {formatTimeShort(duration)}</p>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onOpenProject}
            disabled={busy}
            className="flex-1 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 hover:bg-slate-800 disabled:opacity-40"
          >
            Open project
          </button>
          <button
            type="button"
            onClick={onSaveProject}
            disabled={!hasVideo || busy}
            className="flex-1 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 hover:bg-slate-800 disabled:opacity-40"
          >
            Save project
          </button>
        </div>

        <fieldset className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <legend className="px-1 text-xs font-medium text-slate-400">Range</legend>
          <label className="block text-xs text-slate-500">
            Start (seconds)
            <input
              type="number"
              min={0}
              step={0.01}
              value={startInput}
              onChange={(e) => onStartInput(e.target.value)}
              disabled={!hasVideo || busy}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            />
          </label>
          <label className="block text-xs text-slate-500">
            End (seconds)
            <input
              type="number"
              min={0}
              step={0.01}
              value={endInput}
              onChange={(e) => onEndInput(e.target.value)}
              disabled={!hasVideo || busy}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onSetStartFromPlayhead}
              disabled={!hasVideo || busy}
              className="rounded-md border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Use playhead → start
            </button>
            <button
              type="button"
              onClick={onSetEndFromPlayhead}
              disabled={!hasVideo || busy}
              className="rounded-md border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Use playhead → end
            </button>
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <legend className="px-1 text-xs font-medium text-slate-400">Export settings</legend>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-slate-500">
              CRF
              <input
                type="number"
                min={0}
                max={51}
                step={1}
                value={settings.crf}
                disabled={busy}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    crf: Number(e.target.value),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              />
            </label>
            <label className="block text-xs text-slate-500">
              Preset
              <select
                value={settings.preset}
                disabled={busy}
                onChange={(e) => onSettingsChange({ ...settings, preset: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
              >
                {['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs text-slate-500">
            Audio bitrate
            <input
              type="text"
              value={settings.audioBitrate}
              disabled={busy}
              onChange={(e) => onSettingsChange({ ...settings, audioBitrate: e.target.value })}
              placeholder="192k"
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={settings.fastCopy}
              disabled={busy}
              onChange={(e) => onSettingsChange({ ...settings, fastCopy: e.target.checked })}
              className="h-4 w-4 accent-indigo-500"
            />
            Fast cut (try stream copy first; may be less accurate)
          </label>
        </fieldset>

        <EffectsPanel
          effects={effects}
          onChange={onEffectsChange}
          busy={busy}
          onPickLutFile={onPickLutFile}
        />

        {onGenerateAi && onExportAiReel ? (
          <AiReelPanel
            hasVideo={hasVideo}
            duration={duration}
            sourcePath={sourcePath}
            busy={busy}
            onGenerate={onGenerateAi}
            onExportReel={onExportAiReel}
            canExportAiReel={canExportAiReel}
          />
        ) : null}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onAddSegment}
            disabled={!hasVideo || busy}
            className="rounded-md bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 ring-1 ring-slate-700 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Add segment
          </button>
          <button
            type="button"
            onClick={onCutClip}
            disabled={!hasVideo || busy}
            className="rounded-md bg-amber-700/90 px-3 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Cut clip
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={!hasVideo || busy || !canExportDisk}
            className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Export
          </button>
          {hasVideo && segments.length > 0 && !canExportDisk ? (
            <p className="text-xs text-amber-200/80">
              Use &quot;Load video&quot; (native picker) so export can read the file from disk.
            </p>
          ) : null}
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Segments</h3>
          {segments.length === 0 ? (
            <p className="mt-2 rounded-md border border-dashed border-slate-800 bg-slate-950/50 px-3 py-6 text-center text-sm text-slate-500">
              No segments yet. Set start/end, then add.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {segments.map((seg, idx) => (
                <li
                  key={seg.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/80 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onSelectSegment?.(seg.id)}
                    disabled={busy}
                    className="min-w-0 flex-1 text-left disabled:opacity-60"
                    title="Preview this segment"
                  >
                    <p className="text-xs text-slate-500">#{idx + 1}</p>
                    <p className="truncate font-mono text-sm text-slate-200">
                      {formatTimeShort(seg.start)} → {formatTimeShort(seg.end)}
                    </p>
                    {typeof seg.caption === 'string' && seg.caption.trim() ? (
                      <p className="mt-0.5 truncate text-xs text-slate-400">{seg.caption.trim()}</p>
                    ) : null}
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onMoveSegment?.(seg.id, 'up')}
                      disabled={busy || idx === 0}
                      className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-30"
                      title="Move up"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveSegment?.(seg.id, 'down')}
                      disabled={busy || idx === segments.length - 1}
                      className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-30"
                      title="Move down"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSegment(seg.id)}
                      disabled={busy}
                      className="rounded border border-slate-700 px-2 py-1 text-xs text-rose-300 hover:bg-rose-950/50 disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {(message || error || busy) && (
        <div className="border-t border-slate-800 px-4 py-3 text-sm">
          {busy && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-amber-200">
                <p className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                  Processing…
                </p>
                {onCancel ? (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="rounded border border-amber-400/40 px-2 py-1 text-xs text-amber-100 hover:bg-amber-950/40"
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
              {progress ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>{progress.phase ?? 'ffmpeg'}</span>
                    <span>{typeof progress.percent === 'number' ? `${progress.percent.toFixed(0)}%` : '—'}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
                    <div
                      className="h-full bg-indigo-500 transition-[width]"
                      style={{
                        width:
                          typeof progress.percent === 'number'
                            ? `${Math.max(0, Math.min(100, progress.percent))}%`
                            : '10%',
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          )}
          {error && <p className="mt-1 text-rose-300">{error}</p>}
          {message && !error && <p className="mt-1 text-slate-400">{message}</p>}
        </div>
      )}
    </aside>
  );
}
