/**
 * Run ffmpeg trim in the Electron main process (no HTTP backend).
 * @param {{ inputPath: string; outputPath: string; start: number; end: number }} body
 */
export async function requestTrim(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.trimVideo) {
    throw new Error('Cut clip requires the Electron app (ffmpeg runs in the main process).');
  }
  return api.trimVideo(body);
}

/**
 * Merge segment ranges from one source file (ordered list).
 * @param {{ inputPath: string; outputPath: string; segments: Array<{ start: number, end: number }>; duration?: number }} body
 */
export async function requestMerge(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.mergeSegments) {
    throw new Error('Export requires the Electron app (ffmpeg runs in the main process).');
  }
  return api.mergeSegments(body);
}

export async function cancelJob(jobId) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.cancelJob) return { ok: false };
  return api.cancelJob(jobId);
}

export async function requestPreview(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.previewEffects) {
    throw new Error('Preview effects requires the Electron app.');
  }
  return api.previewEffects(body);
}

export async function requestAiGetSettings() {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.getAiSettings) {
    throw new Error('AI settings require the Electron app.');
  }
  return api.getAiSettings();
}

export async function requestAiSetSettings(patch) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.setAiSettings) {
    throw new Error('AI settings require the Electron app.');
  }
  return api.setAiSettings(patch);
}

export async function requestAiEstimateRough(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.estimateAiRough) {
    throw new Error('AI estimate requires the Electron app.');
  }
  return api.estimateAiRough(body);
}

export async function requestAiGenerateHighlights(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.generateAiHighlights) {
    throw new Error('AI generation requires the Electron app.');
  }
  return api.generateAiHighlights(body);
}

export async function requestExportAiReel(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.exportAiReel) {
    throw new Error('AI reel export requires the Electron app.');
  }
  return api.exportAiReel(body);
}

export async function requestExportTimeline(body) {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api?.exportTimeline) {
    throw new Error('Timeline export requires the Electron app.');
  }
  return api.exportTimeline(body);
}
