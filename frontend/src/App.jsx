import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cancelJob,
  requestAiGenerateHighlights,
  requestExportAiReel,
  requestMerge,
  requestPreview,
  requestTrim,
} from './api.js';
import EditorSidebar from './components/EditorSidebar.jsx';
import VideoPlayerPanel from './components/VideoPlayerPanel.jsx';
import { overlapsAny, segmentsListHasOverlap } from './utils/segments.js';

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function parseTimeInput(raw, fallback) {
  const t = Number.parseFloat(String(raw).trim());
  if (!Number.isFinite(t)) return fallback;
  return t;
}

function isElectronVideoPicker() {
  return typeof window !== 'undefined' && Boolean(window.electronAPI?.openVideoFile);
}

export default function App() {
  const [videoUrl, setVideoUrl] = useState(null);
  const [originalVideoUrl, setOriginalVideoUrl] = useState(null);
  const [sourcePath, setSourcePath] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoEl, setVideoEl] = useState(null);
  const [preview, setPreview] = useState(null); // { start: number, end: number, loop: boolean } | null

  const [startInput, setStartInput] = useState('0');
  const [endInput, setEndInput] = useState('0');

  const [segments, setSegments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [projectPath, setProjectPath] = useState(null);
  const [settings, setSettings] = useState({
    crf: 23,
    preset: 'veryfast',
    audioBitrate: '192k',
    fastCopy: false,
  });
  const [effects, setEffects] = useState([]);
  const [previewMode, setPreviewMode] = useState(false);

  const hasVideo = Boolean(videoUrl);
  const electronVideo = isElectronVideoPicker();

  useEffect(() => {
    return () => {
      if (videoUrl?.startsWith('blob:')) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    // Track original for toggling preview back.
    if (!previewMode) {
      setOriginalVideoUrl(videoUrl);
    }
  }, [previewMode, videoUrl]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onVideoProgress) return;
    const unsub = api.onVideoProgress((evt) => {
      if (!evt?.jobId) return;
      setProgress((prev) => {
        if (!prev || prev.jobId !== evt.jobId) return prev;
        return {
          ...prev,
          percent: typeof evt.percent === 'number' ? evt.percent : prev.percent,
          phase: typeof evt.phase === 'string' ? evt.phase : prev.phase,
        };
      });
    });
    return () => {
      try {
        unsub?.();
      } catch (_) {
        /* ignore */
      }
    };
  }, []);

  const syncEndToDuration = useCallback((d) => {
    if (Number.isFinite(d) && d > 0) {
      setEndInput(d.toFixed(2));
    }
  }, []);

  const resetForNewSource = useCallback(() => {
    setError(null);
    setMessage(null);
    setSegments([]);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setStartInput('0');
    setEndInput('0');
    setProjectPath(null);
    setEffects([]);
  }, []);

  const handleElectronOpenVideo = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.openVideoFile || !api.pathToFileURLFromPath) return;
    const r = await api.openVideoFile();
    if (!r || r.canceled || !r.path) return;

    resetForNewSource();
    setVideoUrl((prev) => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
      return api.pathToFileURLFromPath(r.path);
    });
    setOriginalVideoUrl(api.pathToFileURLFromPath(r.path));
    setSourcePath(r.path);
    setFileName(r.name || r.path);
    setProjectPath(null);
  }, [resetForNewSource]);

  const onPickFile = useCallback(
    (file) => {
      resetForNewSource();
      setVideoUrl((prev) => {
        if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setOriginalVideoUrl(null);
      setFileName(file.name);

      let diskPath = null;
      try {
        diskPath = window.electronAPI?.getPathForFile?.(file) ?? null;
      } catch {
        diskPath = null;
      }
      setSourcePath(diskPath);
      setProjectPath(null);
    },
    [resetForNewSource]
  );

  const onTogglePreviewEffects = useCallback(async () => {
    if (!sourcePath) {
      setError('Preview needs a file on disk. Use the native Load video picker.');
      return;
    }
    const api = window.electronAPI;
    if (!api?.pathToFileURLFromPath) return;

    if (previewMode) {
      setPreviewMode(false);
      setVideoUrl(originalVideoUrl);
      setMessage('Back to original.');
      return;
    }

    const start = Math.max(0, currentTime - 1.5);
    const end = Math.min(duration || currentTime + 1.5, currentTime + 1.5);
    if (!(end > start)) {
      setError('Preview range invalid.');
      return;
    }

    setBusy(true);
    setError(null);
    setMessage('Rendering preview…');
    try {
      const r = await requestPreview({
        inputPath: sourcePath,
        start,
        end,
        settings,
        effects,
      });
      const url = api.pathToFileURLFromPath(r.outputPath);
      setPreviewMode(true);
      setVideoUrl(url);
      setMessage('Preview ready (short clip).');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [currentTime, duration, effects, originalVideoUrl, previewMode, settings, sourcePath]);

  const onPickLutFile = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.openLutFile) {
      setError('LUT selection requires the Electron app.');
      return null;
    }
    try {
      const r = await api.openLutFile();
      if (!r || r.canceled || !r.path) return null;
      return r.path;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, []);

  const buildProjectData = useCallback(() => {
    return {
      version: 1,
      video: {
        sourcePath,
        fileName,
      },
      timeline: {
        duration,
      },
      range: {
        start: startInput,
        end: endInput,
      },
      segments: segments.map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        caption: typeof s.caption === 'string' ? s.caption : '',
      })),
      settings,
      effects,
    };
  }, [duration, effects, endInput, fileName, segments, settings, sourcePath, startInput]);

  const onSaveProject = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.saveProject) {
      setError('Save project requires the Electron app.');
      return;
    }
    try {
      setError(null);
      const base = (fileName || 'project').replace(/\.[^.]+$/, '');
      const defaultName = `${base}.json`;
      const r = await api.saveProject({ defaultName, data: buildProjectData() });
      if (r?.canceled) return;
      setProjectPath(r.filePath || null);
      setMessage(`Project saved: ${r.filePath}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [buildProjectData, fileName]);

  const onOpenProject = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.openProject) {
      setError('Open project requires the Electron app.');
      return;
    }
    try {
      setError(null);
      const r = await api.openProject();
      if (!r || r.canceled) return;
      const data = r.data;
      const src = data?.video?.sourcePath ?? null;
      const name = data?.video?.fileName ?? null;
      const segs = Array.isArray(data?.segments) ? data.segments : [];

      if (typeof src !== 'string' || !src) {
        setError('Project is missing video.sourcePath. Please load the video again.');
        return;
      }
      const fileUrl = window.electronAPI?.pathToFileURLFromPath?.(src);
      if (!fileUrl) {
        setError('Cannot open video from project on this system.');
        return;
      }

      resetForNewSource();
      setVideoUrl(fileUrl);
      setSourcePath(src);
      setFileName(typeof name === 'string' && name ? name : src);
      setSegments(
        segs
          .filter((s) => Number.isFinite(Number(s?.start)) && Number.isFinite(Number(s?.end)))
          .map((s, i) => ({
            id:
              typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `seg-${Date.now()}-${i}`,
            start: Number(s.start),
            end: Number(s.end),
            caption: typeof s.caption === 'string' ? s.caption : '',
          }))
      );
      if (typeof data?.range?.start === 'string') setStartInput(data.range.start);
      if (typeof data?.range?.end === 'string') setEndInput(data.range.end);
      if (data?.settings && typeof data.settings === 'object') {
        setSettings((prev) => ({
          ...prev,
          ...data.settings,
        }));
      }
      if (Array.isArray(data?.effects)) {
        setEffects(data.effects);
      }
      setProjectPath(r.filePath || null);
      setMessage(`Project loaded: ${r.filePath}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [resetForNewSource]);

  const onDurationChange = useCallback(
    (d) => {
      if (!Number.isFinite(d) || d <= 0) {
        setDuration(0);
        return;
      }
      setDuration(d);
      syncEndToDuration(d);
    },
    [syncEndToDuration]
  );

  // Segment preview loop (best-effort; relies on timeupdate from the video element).
  useEffect(() => {
    if (!videoEl || !preview) return;
    if (!hasVideo) return;
    const { start, end, loop } = preview;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return;

    const onTime = () => {
      if (!videoEl) return;
      if (videoEl.currentTime >= end) {
        if (loop) {
          videoEl.currentTime = start;
          void videoEl.play();
        } else {
          videoEl.pause();
        }
      }
    };
    videoEl.addEventListener('timeupdate', onTime);
    return () => videoEl.removeEventListener('timeupdate', onTime);
  }, [hasVideo, preview, videoEl]);

  const parsedRange = useMemo(() => {
    const start = parseTimeInput(startInput, 0);
    const end = parseTimeInput(endInput, 0);
    return { start, end };
  }, [startInput, endInput]);

  const validateRange = useCallback(() => {
    const { start, end } = parsedRange;
    if (!hasVideo || !Number.isFinite(duration) || duration <= 0) {
      return { ok: false, reason: 'Load a video first.' };
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      return { ok: false, reason: 'Start and end must be valid numbers.' };
    }
    if (start < 0 || end < 0) {
      return { ok: false, reason: 'Times cannot be negative.' };
    }
    if (start >= end) {
      return { ok: false, reason: 'Start must be less than end.' };
    }
    const eps = 0.05;
    if (end > duration + eps) {
      return { ok: false, reason: `End cannot exceed duration (${duration.toFixed(2)}s).` };
    }
    if (start > duration + eps) {
      return { ok: false, reason: `Start cannot exceed duration (${duration.toFixed(2)}s).` };
    }
    const cStart = clamp(start, 0, duration);
    const cEnd = clamp(end, 0, duration);
    return { ok: true, start: cStart, end: cEnd };
  }, [duration, hasVideo, parsedRange]);

  const onAddSegment = useCallback(() => {
    setMessage(null);
    const v = validateRange();
    if (!v.ok) {
      setError(v.reason);
      return;
    }
    const candidate = { start: v.start, end: v.end };
    if (overlapsAny(candidate, segments)) {
      setError('That range overlaps an existing segment. Delete or adjust first.');
      return;
    }
    setError(null);
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `seg-${Date.now()}`;
    setSegments((prev) => [...prev, { id, start: candidate.start, end: candidate.end, caption: '' }]);
    setMessage('Segment added.');
  }, [segments, validateRange]);

  const onDeleteSegment = useCallback((id) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
    setMessage(null);
    setError(null);
  }, []);

  const onSelectSegment = useCallback(
    (id) => {
      const seg = segments.find((s) => s.id === id);
      if (!seg) return;
      setStartInput(seg.start.toFixed(2));
      setEndInput(seg.end.toFixed(2));
      setError(null);
      setMessage(`Previewing segment: ${seg.start.toFixed(2)} → ${seg.end.toFixed(2)}`);

      if (videoEl) {
        try {
          videoEl.currentTime = seg.start;
          void videoEl.play();
          setPreview({ start: seg.start, end: seg.end, loop: true });
        } catch (_) {
          /* ignore */
        }
      }
    },
    [segments, videoEl]
  );

  const onMoveSegment = useCallback((id, dir) => {
    setSegments((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx < 0) return prev;
      const nextIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }, []);

  const onSetStartFromPlayhead = useCallback(() => {
    if (!hasVideo) return;
    const t = clamp(currentTime, 0, Math.max(0, duration));
    setStartInput(t.toFixed(2));
    setError(null);
  }, [currentTime, duration, hasVideo]);

  const onSetEndFromPlayhead = useCallback(() => {
    if (!hasVideo) return;
    const t = clamp(currentTime, 0, Math.max(0, duration));
    setEndInput(t.toFixed(2));
    setError(null);
  }, [currentTime, duration, hasVideo]);

  const onCutClip = useCallback(async () => {
    setMessage(null);
    const v = validateRange();
    if (!v.ok) {
      setError(v.reason);
      return;
    }
    if (!sourcePath) {
      setError(
        'ffmpeg needs a real file on disk. In Electron use Load video (native picker), or pick a file that still exposes a path.'
      );
      return;
    }
    const api = window.electronAPI;
    if (!api?.saveTrimmedVideo) {
      setError('Cut clip needs the Electron save dialog. Run the desktop app (not the browser alone).');
      return;
    }

    const base = (fileName || 'clip').replace(/\.[^.]+$/, '');
    const defaultName = `${base}_trim_${v.start.toFixed(1)}-${v.end.toFixed(1)}.mp4`;

    const jobId =
      typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `job-${Date.now()}`;

    setError(null);
    setBusy(true);
    setProgress({ jobId, percent: 0, phase: 'trim' });
    try {
      const save = await api.saveTrimmedVideo({ defaultName });
      if (save.canceled || !save.filePath) {
        return;
      }
      const result = await requestTrim({
        jobId,
        inputPath: sourcePath,
        outputPath: save.filePath,
        start: v.start,
        end: v.end,
        settings,
        effects,
      });
      setMessage(`Clip saved: ${result.outputPath}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, [effects, fileName, settings, sourcePath, validateRange]);

  const validateSegmentsForMerge = useCallback(() => {
    if (segments.length === 0) {
      return { ok: false, reason: 'Add at least one segment.' };
    }
    const ranges = segments.map((s) => ({ start: s.start, end: s.end }));
    if (segmentsListHasOverlap(ranges)) {
      return { ok: false, reason: 'Segments overlap; delete or adjust before export.' };
    }
    const eps = 0.05;
    if (!Number.isFinite(duration) || duration <= 0) {
      return { ok: false, reason: 'Video duration is not ready yet.' };
    }
    for (let i = 0; i < ranges.length; i += 1) {
      const s = ranges[i];
      if (!Number.isFinite(s.start) || !Number.isFinite(s.end) || s.start >= s.end) {
        return { ok: false, reason: `Segment #${i + 1} has invalid times.` };
      }
      if (s.start < 0 || s.end < 0) {
        return { ok: false, reason: `Segment #${i + 1}: times cannot be negative.` };
      }
      if (s.end > duration + eps) {
        return { ok: false, reason: `Segment #${i + 1} ends after the video duration.` };
      }
      if (s.start > duration + eps) {
        return { ok: false, reason: `Segment #${i + 1} starts after the video duration.` };
      }
    }
    return { ok: true, ranges };
  }, [duration, segments]);

  const onGenerateAi = useCallback(
    async (opts) => {
      if (!sourcePath) {
        setError('AI needs a file on disk. Use Load video (native picker).');
        return;
      }
      const api = window.electronAPI;
      if (!api?.generateAiHighlights) {
        setError('AI generation requires the Electron app.');
        return;
      }

      const jobId =
        typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `job-${Date.now()}`;

      setError(null);
      setMessage(null);
      setBusy(true);
      setProgress({ jobId, percent: 0, phase: 'ai:extract' });
      try {
        const r = await requestAiGenerateHighlights({
          jobId,
          inputPath: sourcePath,
          duration,
          provider: opts.provider,
          language: opts.language,
          apiBaseUrl: opts.apiBaseUrl,
          highlightsModel: opts.highlightsModel,
          ollamaBaseUrl: opts.ollamaBaseUrl,
          ollamaHighlightsModel: opts.ollamaHighlightsModel,
          maxHighlights: opts.maxHighlights,
          maxTotalHighlightSec: opts.maxTotalHighlightSec,
          maxPerHighlightSec: opts.maxPerHighlightSec,
        });

        const next = Array.isArray(r?.segments)
          ? r.segments.map((s, i) => ({
              id:
                typeof crypto !== 'undefined' && crypto.randomUUID
                  ? crypto.randomUUID()
                  : `seg-${Date.now()}-${i}`,
              start: Number(s.start),
              end: Number(s.end),
              caption: typeof s.caption === 'string' ? s.caption : '',
            }))
          : [];

        setSegments(next);
        setMessage(`AI applied ${next.length} segment(s).`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [duration, sourcePath]
  );

  const onExportAiReel = useCallback(
    async (opts) => {
      setMessage(null);
      const v = validateSegmentsForMerge();
      if (!v.ok) {
        setError(v.reason);
        return;
      }
      if (!sourcePath) {
        setError('Export needs a file on disk. Use Load video (native picker).');
        return;
      }
      const api = window.electronAPI;
      if (!api?.saveTrimmedVideo || !api?.exportAiReel) {
        setError('AI reel export requires the Electron app.');
        return;
      }

      const base = (fileName || 'clip').replace(/\.[^.]+$/, '');
      const defaultName = `${base}_reel_9x16.mp4`;

      const jobId =
        typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `job-${Date.now()}`;

      setError(null);
      setBusy(true);
      setProgress({ jobId, percent: 0, phase: 'reel:trim' });
      try {
        const save = await api.saveTrimmedVideo({
          title: 'Export AI reel (9:16)',
          defaultName,
        });
        if (save.canceled || !save.filePath) {
          return;
        }

        const payloadSegments = segments.map((s) => {
          const row = { start: s.start, end: s.end };
          if (typeof s.caption === 'string' && s.caption.trim()) {
            row.caption = s.caption.trim();
          }
          return row;
        });

        const result = await requestExportAiReel({
          jobId,
          inputPath: sourcePath,
          outputPath: save.filePath,
          segments: payloadSegments,
          duration,
          language: opts.language === 'th' ? 'th' : 'en',
          settings: { ...settings, fastCopy: false },
          effects,
        });
        setMessage(`AI reel exported: ${result.outputPath}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [duration, effects, fileName, segments, settings, sourcePath, validateSegmentsForMerge]
  );

  const onExport = useCallback(async () => {
    setMessage(null);
    const v = validateSegmentsForMerge();
    if (!v.ok) {
      setError(v.reason);
      return;
    }
    if (!sourcePath) {
      setError(
        'Export needs a file on disk. In Electron use Load video (native picker), or a file path from the system picker.'
      );
      return;
    }
    const api = window.electronAPI;
    if (!api?.saveTrimmedVideo || !api?.mergeSegments) {
      setError('Export needs the Electron app with merge support.');
      return;
    }

    const base = (fileName || 'clip').replace(/\.[^.]+$/, '');
    const defaultName = `${base}_merged_${v.ranges.length}seg.mp4`;

    const jobId =
      typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `job-${Date.now()}`;

    setError(null);
    setBusy(true);
    setProgress({ jobId, percent: 0, phase: 'merge:trim' });
    try {
      const save = await api.saveTrimmedVideo({
        title: 'Export merged video',
        defaultName,
      });
      if (save.canceled || !save.filePath) {
        return;
      }
      const result = await requestMerge({
        jobId,
        inputPath: sourcePath,
        outputPath: save.filePath,
        segments: v.ranges,
        duration,
        settings: { ...settings, fastCopy: false },
        effects,
      });
      setMessage(`Exported: ${result.outputPath}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, [duration, effects, fileName, settings, sourcePath, validateSegmentsForMerge]);

  const onCancel = useCallback(async () => {
    if (!progress?.jobId) return;
    try {
      await cancelJob(progress.jobId);
      setMessage('Cancelled.');
    } catch (_) {
      /* ignore */
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, [progress]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-950 text-slate-100">
      <header className="shrink-0 border-b border-slate-800 px-4 py-2.5">
        <h1 className="text-base font-semibold tracking-tight">Desktop Video Editor</h1>
        <p className="text-xs text-slate-500">
          Cut / export run ffmpeg in Electron main; merge uses segment order (top → bottom).
        </p>
      </header>

      <div className="flex min-h-0 flex-1 flex-row">
        <VideoPlayerPanel
          videoUrl={videoUrl}
          fileName={fileName}
          duration={duration}
          currentTime={currentTime}
          isPlaying={isPlaying}
          onPickFile={onPickFile}
          onElectronPick={electronVideo ? handleElectronOpenVideo : undefined}
          onTimeUpdate={setCurrentTime}
          onDurationChange={onDurationChange}
          onPlayingChange={setIsPlaying}
          onVideoEl={setVideoEl}
          secondaryAction={
            sourcePath
              ? {
                  label: previewMode ? 'Back' : 'Preview effects',
                  onClick: onTogglePreviewEffects,
                  disabled: busy,
                }
              : null
          }
        />
        <EditorSidebar
          canExportDisk={Boolean(sourcePath) && segments.length > 0}
          sourcePath={sourcePath}
          onGenerateAi={onGenerateAi}
          onExportAiReel={onExportAiReel}
          canExportAiReel={Boolean(sourcePath) && segments.length > 0}
          settings={settings}
          onSettingsChange={setSettings}
          effects={effects}
          onEffectsChange={setEffects}
          onPickLutFile={onPickLutFile}
          duration={duration}
          currentTime={currentTime}
          startInput={startInput}
          endInput={endInput}
          onStartInput={(v) => {
            setStartInput(v);
            setError(null);
          }}
          onEndInput={(v) => {
            setEndInput(v);
            setError(null);
          }}
          onSetStartFromPlayhead={onSetStartFromPlayhead}
          onSetEndFromPlayhead={onSetEndFromPlayhead}
          onAddSegment={onAddSegment}
          onCutClip={onCutClip}
          onExport={onExport}
          segments={segments}
          onSelectSegment={onSelectSegment}
          onMoveSegment={onMoveSegment}
          onDeleteSegment={onDeleteSegment}
          onSaveProject={onSaveProject}
          onOpenProject={onOpenProject}
          progress={progress}
          onCancel={busy ? onCancel : undefined}
          message={message}
          error={error}
          busy={busy}
          hasVideo={hasVideo}
        />
      </div>
    </div>
  );
}
