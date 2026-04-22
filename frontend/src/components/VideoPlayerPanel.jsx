import { useCallback, useEffect, useRef } from 'react';
import { formatTime } from '../utils/timeFormat.js';

/**
 * @param {{
 *   videoUrl: string | null;
 *   fileName: string | null;
 *   duration: number;
 *   currentTime: number;
 *   isPlaying: boolean;
 *   onPickFile: (file: File) => void;
 *   onElectronPick?: () => void | Promise<void>;
 *   onTimeUpdate: (t: number) => void;
 *   onDurationChange: (d: number) => void;
 *   onPlayingChange: (v: boolean) => void;
 *   onVideoEl?: (el: HTMLVideoElement | null) => void;
 *   secondaryAction?: { label: string; onClick: () => void; disabled?: boolean } | null;
 * }} props
 */
export default function VideoPlayerPanel({
  videoUrl,
  fileName,
  duration,
  currentTime,
  isPlaying,
  onPickFile,
  onElectronPick,
  onTimeUpdate,
  onDurationChange,
  onPlayingChange,
  onVideoEl,
  secondaryAction = null,
}) {
  const videoRef = useRef(null);
  const fileInputRef = useRef(null);

  const onFileChange = useCallback(
    (e) => {
      const file = e.target.files?.[0];
      if (file) onPickFile(file);
      e.target.value = '';
    },
    [onPickFile]
  );

  const openPicker = useCallback(() => {
    if (onElectronPick) {
      void onElectronPick();
      return;
    }
    fileInputRef.current?.click();
  }, [onElectronPick]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  }, []);

  const onSeek = useCallback(
    (e) => {
      const el = videoRef.current;
      if (!el || !Number.isFinite(duration) || duration <= 0) return;
      const next = Number(e.target.value);
      el.currentTime = next;
      onTimeUpdate(next);
    },
    [duration, onTimeUpdate]
  );

  useEffect(() => {
    onVideoEl?.(videoRef.current);
    return () => onVideoEl?.(null);
  }, [onVideoEl]);

  return (
    <section className="flex min-h-0 flex-1 flex-col border-r border-slate-800 bg-slate-950">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-200">
            {fileName ?? 'No video loaded'}
          </p>
          <p className="text-xs text-slate-500">
            {videoUrl ? `${formatTime(currentTime)} / ${formatTime(duration)}` : '—'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/*"
            className="hidden"
            onChange={onFileChange}
          />
          <button
            type="button"
            onClick={openPicker}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-950"
          >
            Load video
          </button>
          {secondaryAction ? (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              disabled={secondaryAction.disabled}
              className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-40"
            >
              {secondaryAction.label}
            </button>
          ) : null}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black p-4">
        {!videoUrl ? (
          <div className="max-w-md rounded-xl border border-dashed border-slate-700 bg-slate-900/50 px-8 py-12 text-center">
            <p className="text-sm font-medium text-slate-300">Preview</p>
            <p className="mt-2 text-sm text-slate-500">
              Choose a local MP4 (or compatible) file to preview it here.
            </p>
            <button
              type="button"
              onClick={openPicker}
              className="mt-6 rounded-md border border-slate-600 bg-slate-800 px-4 py-2 text-sm text-slate-200 hover:bg-slate-700"
            >
              Browse files
            </button>
          </div>
        ) : (
          <video
            ref={videoRef}
            className="max-h-full max-w-full rounded-lg shadow-lg outline-none ring-1 ring-slate-800"
            src={videoUrl}
            playsInline
            onTimeUpdate={() => {
              const el = videoRef.current;
              if (el) onTimeUpdate(el.currentTime);
            }}
            onLoadedMetadata={() => {
              const el = videoRef.current;
              if (el) onDurationChange(el.duration);
            }}
            onPlay={() => onPlayingChange(true)}
            onPause={() => onPlayingChange(false)}
            onEnded={() => onPlayingChange(false)}
          />
        )}
      </div>

      <div className="border-t border-slate-800 bg-slate-900/80 px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={!videoUrl}
            onClick={togglePlay}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-900 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
              </svg>
            ) : (
              <svg className="h-4 w-4 pl-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
          <input
            type="range"
            min={0}
            max={Number.isFinite(duration) && duration > 0 ? duration : 0}
            step={0.05}
            value={Math.min(currentTime, duration || 0)}
            disabled={!videoUrl || !Number.isFinite(duration) || duration <= 0}
            onChange={onSeek}
            className="h-2 flex-1 cursor-pointer accent-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          />
        </div>
      </div>
    </section>
  );
}
