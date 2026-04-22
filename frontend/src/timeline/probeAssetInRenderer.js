export async function probeAssetInRenderer(fileUrl) {
  return await new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.onloadedmetadata = () => {
      const durationSec = Number.isFinite(v.duration) ? v.duration : null;
      const width = Number.isFinite(v.videoWidth) ? v.videoWidth : null;
      const height = Number.isFinite(v.videoHeight) ? v.videoHeight : null;
      // fps isn't reliably available via HTMLMediaElement; keep null.
      resolve({ durationSec, width, height, fps: null });
    };
    v.onerror = () => resolve({ durationSec: null, width: null, height: null, fps: null });
    v.src = fileUrl;
  });
}

