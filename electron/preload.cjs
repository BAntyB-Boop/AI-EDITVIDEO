const { contextBridge, ipcRenderer, webUtils } = require('electron');
const { pathToFileURL } = require('node:url');

const ALLOWED_INVOKE = new Set([
  'dialog:openVideo',
  'dialog:openVideos',
  'dialog:openLut',
  'dialog:saveTrimmedVideo',
  'video:trim',
  'video:merge',
  'video:cancel',
  'video:preview',
  'video:exportAiReel',
  'video:exportTimeline',
  'project:save',
  'project:open',
  'ai:getSettings',
  'ai:setSettings',
  'ai:estimateRough',
  'ai:generateHighlights',
]);

const ipc = {
  invoke(channel, ...args) {
    if (!ALLOWED_INVOKE.has(channel)) {
      return Promise.reject(new Error(`Blocked IPC channel: ${channel}`));
    }
    return ipcRenderer.invoke(channel, ...args);
  },
};

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  ipc,
  openVideoFile: () => ipcRenderer.invoke('dialog:openVideo'),
  openVideoFiles: () => ipcRenderer.invoke('dialog:openVideos'),
  openLutFile: () => ipcRenderer.invoke('dialog:openLut'),
  saveTrimmedVideo: (options) => ipcRenderer.invoke('dialog:saveTrimmedVideo', options),
  trimVideo: (payload) => ipcRenderer.invoke('video:trim', payload),
  mergeSegments: (payload) => ipcRenderer.invoke('video:merge', payload),
  previewEffects: (payload) => ipcRenderer.invoke('video:preview', payload),
  cancelJob: (jobId) => ipcRenderer.invoke('video:cancel', { jobId }),
  onVideoProgress: (listener) => {
    const wrapped = (_event, payload) => listener(payload);
    ipcRenderer.on('video:progress', wrapped);
    return () => ipcRenderer.removeListener('video:progress', wrapped);
  },
  saveProject: (payload) => ipcRenderer.invoke('project:save', payload),
  openProject: () => ipcRenderer.invoke('project:open'),
  getAiSettings: () => ipcRenderer.invoke('ai:getSettings'),
  setAiSettings: (patch) => ipcRenderer.invoke('ai:setSettings', patch),
  estimateAiRough: (payload) => ipcRenderer.invoke('ai:estimateRough', payload),
  generateAiHighlights: (payload) => ipcRenderer.invoke('ai:generateHighlights', payload),
  exportAiReel: (payload) => ipcRenderer.invoke('video:exportAiReel', payload),
  exportTimeline: (payload) => ipcRenderer.invoke('video:exportTimeline', payload),
  pathToFileURLFromPath: (p) => pathToFileURL(p).href,
  getPathForFile(file) {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return null;
    }
  },
});
