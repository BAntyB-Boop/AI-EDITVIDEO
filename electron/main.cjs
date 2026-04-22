const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

/** Prefer bundled ffmpeg (production); dev can still override with FFMPEG_PATH. */
function initBundledFfmpeg() {
  if (process.env.FFMPEG_PATH) {
    return;
  }
  try {
    const ffmpegPath = require('ffmpeg-static');
    if (typeof ffmpegPath === 'string' && ffmpegPath.length > 0) {
      process.env.FFMPEG_PATH = ffmpegPath;
    }
  } catch (e) {
    console.warn('[ffmpeg] ffmpeg-static not loaded, relying on PATH:', e?.message || e);
  }
}

initBundledFfmpeg();

const { trimVideoJob, concatPartsToOutput, renderPreviewClip } = require('../services/videoService.js');
const { validateTrimRequest } = require('../services/validateTrimRequest.js');
const { validateMergeRequest } = require('../services/validateMergeRequest.js');
const { validateAiGenerateRequest } = require('../services/validateAiGenerateRequest.js');
const { validateExportAiReelRequest } = require('../services/validateExportAiReelRequest.js');
const { extractAudioWav16kMono } = require('../services/extractAudioWav.js');
const { transcribeOpenAiVerbose } = require('../services/ai/transcribeOpenAi.js');
const { generateHighlightsOpenAi } = require('../services/ai/generateHighlightsOpenAi.js');
const { generateHighlightsOllama } = require('../services/ai/generateHighlightsOllama.js');
const { getAiSettingsSafe, setAiSettings, getOpenAiApiKey } = require('../services/aiSettingsPersistence.cjs');
const { probeMediaDurationSeconds } = require('../services/probeMediaDuration.js');
const { estimateRoughCostUsd, estimateRoughCostUsdOllamaLocal } = require('../services/ai/estimateRoughCost.js');
const { exportAiReelJob } = require('../services/video/exportAiReelJob.js');
const { exportTimelineJob } = require('../services/video/exportTimelineJob.js');
const { validateExportTimelineRequest } = require('../services/validateExportTimelineRequest.js');

/** @type {Map<string, { cancel: () => void }>} */
const jobs = new Map();

function sendJobEvent(sender, channel, payload) {
  try {
    sender.send(channel, payload);
  } catch (_) {
    /* ignore */
  }
}

function getBundledFontsDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'fonts');
  }
  return path.join(__dirname, '..', 'assets', 'fonts');
}

function registerIpcHandlers() {
  ipcMain.handle('video:trim', async (_event, body) => {
    const jobId = typeof body?.jobId === 'string' ? body.jobId : null;
    const v = validateTrimRequest(body);
    if (!v.ok) {
      throw new Error(v.error);
    }
    const { promise, cancel } = trimVideoJob({
      inputPath: v.inputPath,
      outputPath: v.outputPath,
      start: v.start,
      end: v.end,
      settings: v.settings,
      effects: body?.effects ?? [],
    }, {
      onProgress: (p) => {
        if (!jobId) return;
        const percent = typeof p?.percent === 'number' ? p.percent : null;
        sendJobEvent(_event.sender, 'video:progress', {
          jobId,
          phase: 'trim',
          percent,
          timemark: p?.timemark ?? null,
        });
      },
    });

    if (jobId) jobs.set(jobId, { cancel });
    try {
      const result = await promise;
      return { ok: true, outputPath: result.outputPath };
    } finally {
      if (jobId) jobs.delete(jobId);
    }
  });

  ipcMain.handle('video:merge', async (_event, body) => {
    const jobId = typeof body?.jobId === 'string' ? body.jobId : null;
    const v = validateMergeRequest(body);
    if (!v.ok) {
      throw new Error(v.error);
    }

    let cancelled = false;
    let cancelFn = () => {
      cancelled = true;
    };
    if (jobId) jobs.set(jobId, { cancel: () => cancelFn() });

    try {
      // Trim parts sequentially and emit a coarse overall percent (0–90).
      const total = v.segments.length;
      const partOutputs = [];
      for (let i = 0; i < total; i += 1) {
        if (cancelled) throw new Error('Cancelled');
        const seg = v.segments[i];
        const tmpOut = `${v.outputPath}.part-${String(i).padStart(4, '0')}.mp4`;
        partOutputs.push(tmpOut);
        const { promise, cancel } = trimVideoJob({
          inputPath: v.inputPath,
          outputPath: tmpOut,
          start: seg.start,
          end: seg.end,
          settings: { ...(v.settings ?? {}), fastCopy: false },
          effects: body?.effects ?? [],
        }, {
          onProgress: (p) => {
            if (!jobId) return;
            const partPct = typeof p?.percent === 'number' ? p.percent : 0;
            const overall = ((i + partPct / 100) / total) * 90;
            sendJobEvent(_event.sender, 'video:progress', {
              jobId,
              phase: 'merge:trim',
              percent: overall,
              timemark: p?.timemark ?? null,
            });
          },
        });
        cancelFn = () => {
          cancelled = true;
          cancel();
        };
        await promise;
      }

      if (cancelled) throw new Error('Cancelled');

      sendJobEvent(_event.sender, 'video:progress', {
        jobId,
        phase: 'merge:concat',
        percent: 92,
        timemark: null,
      });

      const result = await concatPartsToOutput({
        parts: partOutputs,
        outputPath: v.outputPath,
        settings: v.settings,
      });

      sendJobEvent(_event.sender, 'video:progress', {
        jobId,
        phase: 'done',
        percent: 100,
        timemark: null,
      });

      return { ok: true, outputPath: result.outputPath };
    } finally {
      if (jobId) jobs.delete(jobId);
    }
  });

  ipcMain.handle('video:cancel', async (_event, body) => {
    const jobId = typeof body?.jobId === 'string' ? body.jobId : null;
    if (!jobId) return { ok: false };
    const job = jobs.get(jobId);
    if (!job) return { ok: false };
    try {
      job.cancel();
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('video:preview', async (_event, body) => {
    const inputPath = typeof body?.inputPath === 'string' ? body.inputPath : '';
    const start = Number(body?.start);
    const end = Number(body?.end);
    const effects = body?.effects ?? [];
    const settings = body?.settings ?? null;
    const result = await renderPreviewClip({ inputPath, start, end, effects, settings });
    return { ok: true, outputPath: result.outputPath };
  });

  ipcMain.handle('dialog:openVideo', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
      title: 'Open video',
      properties: ['openFile'],
      filters: [
        { name: 'Video', extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (canceled || !filePaths?.[0]) {
      return { canceled: true };
    }
    const filePath = filePaths[0];
    return { canceled: false, path: filePath, name: path.basename(filePath) };
  });

  ipcMain.handle('dialog:openVideos', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
      title: 'Import media',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media', extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v', 'mp3', 'wav', 'm4a', 'aac'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (canceled || !Array.isArray(filePaths) || filePaths.length === 0) {
      return { canceled: true, items: [] };
    }
    const items = filePaths.map((p) => ({ path: p, name: path.basename(p) }));
    return { canceled: false, items };
  });

  ipcMain.handle('dialog:openLut', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
      title: 'Open LUT (.cube)',
      properties: ['openFile'],
      filters: [
        { name: 'LUT', extensions: ['cube'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (canceled || !filePaths?.[0]) return { canceled: true };
    return { canceled: false, path: filePaths[0] };
  });

  ipcMain.handle('dialog:saveTrimmedVideo', async (_event, options = {}) => {
    const win = BrowserWindow.getFocusedWindow();
    const defaultName = typeof options.defaultName === 'string' ? options.defaultName : 'clip.mp4';
    const title =
      typeof options.title === 'string' && options.title.trim()
        ? options.title.trim()
        : 'Save trimmed clip';
    const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, {
      title,
      defaultPath: defaultName,
      filters: [{ name: 'MP4', extensions: ['mp4'] }],
    });
    if (canceled || !filePath) {
      return { canceled: true, filePath: null };
    }
    let fp = filePath;
    if (!fp.toLowerCase().endsWith('.mp4')) {
      fp += '.mp4';
    }
    return { canceled: false, filePath: fp };
  });

  ipcMain.handle('project:save', async (_event, body) => {
    const win = BrowserWindow.getFocusedWindow();
    const defaultName =
      typeof body?.defaultName === 'string' && body.defaultName.trim() ? body.defaultName.trim() : 'project.json';
    const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, {
      title: 'Save project',
      defaultPath: defaultName,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { canceled: true };
    const fp = filePath.toLowerCase().endsWith('.json') ? filePath : `${filePath}.json`;
    const data = body?.data ?? null;
    fs.writeFileSync(fp, JSON.stringify(data, null, 2), 'utf8');
    return { canceled: false, filePath: fp };
  });

  ipcMain.handle('project:open', async () => {
    const win = BrowserWindow.getFocusedWindow();
    const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
      title: 'Open project',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePaths?.[0]) return { canceled: true };
    const fp = filePaths[0];
    const raw = fs.readFileSync(fp, 'utf8');
    const data = JSON.parse(raw);
    return { canceled: false, filePath: fp, data };
  });

  ipcMain.handle('ai:getSettings', async () => {
    return { ok: true, settings: getAiSettingsSafe() };
  });

  ipcMain.handle('ai:setSettings', async (_event, patch) => {
    return { ok: true, settings: setAiSettings(patch) };
  });

  ipcMain.handle('ai:estimateRough', async (_event, body) => {
    const durationSec = Number(body?.durationSec);
    const transcriptChars = Number(body?.transcriptChars);
    const settings = getAiSettingsSafe();
    const provider = typeof body?.provider === 'string' ? body.provider : settings.provider;
    const dur = Number.isFinite(durationSec) ? durationSec : 0;
    const chars = Number.isFinite(transcriptChars) ? transcriptChars : 0;
    const est =
      provider === 'ollama'
        ? estimateRoughCostUsdOllamaLocal({ durationSec: dur })
        : estimateRoughCostUsd({ durationSec: dur, transcriptChars: chars });
    return { ok: true, estimate: est };
  });

  ipcMain.handle('ai:generateHighlights', async (_event, body) => {
    const jobId = typeof body?.jobId === 'string' ? body.jobId : null;
    const ac = new AbortController();
    if (jobId) {
      jobs.set(jobId, { cancel: () => ac.abort() });
    }
    let tmpDir = null;
    try {
      const v = validateAiGenerateRequest(body);
      if (!v.ok) {
        throw new Error(v.error);
      }

      const settings = getAiSettingsSafe();
      if (!settings.aiEnabled) {
        throw new Error('AI is disabled in settings');
      }

      const apiKey = getOpenAiApiKey();

      let duration = v.duration;
      if (!duration || duration <= 0) {
        duration = probeMediaDurationSeconds(v.inputPath);
      }

      const lang = v.language === 'th' || v.language === 'en' ? v.language : settings.subtitleLanguage;

      const baseUrl =
        typeof body?.apiBaseUrl === 'string' && body.apiBaseUrl.trim()
          ? body.apiBaseUrl.trim().replace(/\/+$/, '')
          : settings.apiBaseUrl;

      const maxHighlights = Number.isFinite(Number(body?.maxHighlights)) && Number(body.maxHighlights) > 0
        ? Number(body.maxHighlights)
        : settings.maxHighlights;
      const maxTotalHighlightSec =
        Number.isFinite(Number(body?.maxTotalHighlightSec)) && Number(body.maxTotalHighlightSec) > 0
          ? Number(body.maxTotalHighlightSec)
          : settings.maxTotalHighlightSec;
      const maxPerHighlightSec =
        Number.isFinite(Number(body?.maxPerHighlightSec)) && Number(body.maxPerHighlightSec) > 0
          ? Number(body.maxPerHighlightSec)
          : settings.maxPerHighlightSec;

      const provider =
        typeof body?.provider === 'string' ? body.provider : settings.provider;
      const effectiveProvider = provider === 'ollama' ? 'ollama' : 'openai';

      if (effectiveProvider === 'openai' && !apiKey) {
        throw new Error('Add an OpenAI API key in AI settings (or switch provider to Ollama).');
      }

      const highlightsModel =
        typeof body?.highlightsModel === 'string' && body.highlightsModel.trim()
          ? body.highlightsModel.trim()
          : settings.highlightsModel;
      const ollamaHighlightsModel =
        typeof body?.ollamaHighlightsModel === 'string' && body.ollamaHighlightsModel.trim()
          ? body.ollamaHighlightsModel.trim()
          : settings.ollamaHighlightsModel;
      const ollamaBaseUrl =
        typeof body?.ollamaBaseUrl === 'string' && body.ollamaBaseUrl.trim()
          ? body.ollamaBaseUrl.trim().replace(/\/+$/, '')
          : settings.ollamaBaseUrl;

      tmpDir = path.join(os.tmpdir(), `video-editor-ai-${crypto.randomBytes(8).toString('hex')}`);
      fs.mkdirSync(tmpDir, { recursive: true });
      const wavPath = path.join(tmpDir, 'extract.wav');

      sendJobEvent(_event.sender, 'video:progress', {
        jobId,
        phase: 'ai:extract',
        percent: 5,
        timemark: null,
      });
      await extractAudioWav16kMono({ inputPath: v.inputPath, outputWavPath: wavPath, signal: ac.signal });

      sendJobEvent(_event.sender, 'video:progress', {
        jobId,
        phase: 'ai:transcribe',
        percent: 25,
        timemark: null,
      });
      const transcript = await transcribeOpenAiVerbose({
        audioPath: wavPath,
        apiKey,
        baseUrl,
        language: lang,
        signal: ac.signal,
      });

      let transcriptSegments = transcript.segments;
      if (!Array.isArray(transcriptSegments) || transcriptSegments.length === 0) {
        const fullText = typeof transcript.text === 'string' ? transcript.text.trim() : '';
        if (fullText) {
          transcriptSegments = [{ start: 0, end: Math.max(0.1, duration), text: fullText }];
        } else {
          transcriptSegments = [];
        }
      }

      sendJobEvent(_event.sender, 'video:progress', {
        jobId,
        phase: 'ai:highlights',
        percent: 55,
        timemark: null,
      });
      const highlights =
        effectiveProvider === 'ollama'
          ? await generateHighlightsOllama({
              baseUrl: ollamaBaseUrl,
              model: ollamaHighlightsModel,
              videoDurationSec: duration,
              transcriptSegments,
              maxHighlights,
              maxTotalSec: maxTotalHighlightSec,
              maxPerSec: maxPerHighlightSec,
              signal: ac.signal,
            })
          : await generateHighlightsOpenAi({
              apiKey,
              baseUrl,
              model: highlightsModel,
              videoDurationSec: duration,
              transcriptSegments,
              maxHighlights,
              maxTotalSec: maxTotalHighlightSec,
              maxPerSec: maxPerHighlightSec,
              signal: ac.signal,
            });

      sendJobEvent(_event.sender, 'video:progress', {
        jobId,
        phase: 'done',
        percent: 100,
        timemark: null,
      });

      const segments = highlights.map((h) => ({
        start: h.start,
        end: h.end,
        caption: h.text,
      }));

      return { ok: true, segments, duration, transcriptChars: transcript.text.length };
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch (_) {
          /* ignore */
        }
      }
      if (jobId) {
        jobs.delete(jobId);
      }
    }
  });

  ipcMain.handle('video:exportAiReel', async (_event, body) => {
    const jobId = typeof body?.jobId === 'string' ? body.jobId : null;
    const ac = new AbortController();
    if (jobId) {
      jobs.set(jobId, { cancel: () => ac.abort() });
    }
    try {
      const v = validateExportAiReelRequest(body);
      if (!v.ok) {
        throw new Error(v.error);
      }
      const fontsDir = getBundledFontsDir();
      if (!fs.existsSync(fontsDir)) {
        throw new Error(`Bundled fonts not found at: ${fontsDir}`);
      }

      await exportAiReelJob({
        inputPath: v.inputPath,
        outputPath: v.outputPath,
        segments: v.segments,
        settings: v.settings,
        language: v.language,
        fontsDir,
        effects: v.effects,
        signal: ac.signal,
        onProgress: (p) => {
          if (!jobId) return;
          sendJobEvent(_event.sender, 'video:progress', {
            jobId,
            phase: p.phase,
            percent: typeof p.percent === 'number' ? p.percent : null,
            timemark: null,
          });
        },
      });

      return { ok: true, outputPath: v.outputPath };
    } finally {
      if (jobId) {
        jobs.delete(jobId);
      }
    }
  });

  ipcMain.handle('video:exportTimeline', async (_event, body) => {
    const jobId = typeof body?.jobId === 'string' ? body.jobId : null;
    const ac = new AbortController();
    if (jobId) {
      jobs.set(jobId, { cancel: () => ac.abort() });
    }
    try {
      const v = validateExportTimelineRequest(body);
      if (!v.ok) throw new Error(v.error);

      await exportTimelineJob({
        outputPath: v.outputPath,
        timeline: v.timeline,
        settings: v.settings,
        signal: ac.signal,
        onProgress: (p) => {
          if (!jobId) return;
          sendJobEvent(_event.sender, 'video:progress', {
            jobId,
            phase: p.phase,
            percent: typeof p.percent === 'number' ? p.percent : null,
            timemark: null,
          });
        },
      });

      return { ok: true, outputPath: v.outputPath };
    } finally {
      if (jobId) jobs.delete(jobId);
    }
  });
}

function getPreloadPath() {
  return path.join(__dirname, 'preload.cjs');
}

/**
 * Unpackaged + NODE_ENV=production → load built Vite output (local prod smoke test).
 * Otherwise unpackaged → assume Vite dev server. Packaged → dist inside app (adjust when packaging).
 */
function getRendererLoadOptions() {
  if (app.isPackaged) {
    const indexHtml = path.join(__dirname, '..', 'frontend', 'dist', 'index.html');
    return { loadFile: indexHtml, devTools: false };
  }
  if (process.env.NODE_ENV === 'production') {
    const indexHtml = path.join(__dirname, '..', 'frontend', 'dist', 'index.html');
    return { loadFile: indexHtml, devTools: false };
  }
  return { loadURL: 'http://localhost:5173', devTools: true };
}

function createMainWindow() {
  const target = getRendererLoadOptions();
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Allow <video src="file://..."> while UI is served from http://localhost during dev.
      webSecurity: !target.loadURL,
    },
  });

  win.once('ready-to-show', () => win.show());
  if (target.loadURL) {
    win.loadURL(target.loadURL).catch((err) => {
      console.error('Failed to load dev server:', err.message);
    });
    if (target.devTools) {
      win.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    win.loadFile(target.loadFile);
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
