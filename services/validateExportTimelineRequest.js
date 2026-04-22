/**
 * @param {unknown} body
 * @returns {{
 *   ok: true;
 *   outputPath: string;
 *   timeline: {
 *     durationSec: number;
     tracks: Array<{
 *       id: string;
 *       type: 'video'|'audio';
 *       name?: string;
 *       items: Array<{
 *         id: string;
 *         mediaPath: string;
 *         timelineStartSec: number;
 *         timelineEndSec: number;
 *         sourceInSec: number;
 *         sourceOutSec: number;
 *       }>;
 *     }>;
 *   };
 *   settings: any;
 * } | { ok: false; error: string }}
 */
function validateExportTimelineRequest(body) {
  const outputPath = body?.outputPath;
  const timeline = body?.timeline;
  const settings = body?.settings ?? null;

  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    return { ok: false, error: 'outputPath is required' };
  }
  if (!timeline || typeof timeline !== 'object') {
    return { ok: false, error: 'timeline is required' };
  }
  const durationSec = Number(timeline.durationSec);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return { ok: false, error: 'timeline.durationSec must be > 0' };
  }
  if (!Array.isArray(timeline.tracks) || timeline.tracks.length === 0) {
    return { ok: false, error: 'timeline.tracks is required' };
  }

  /** @type {any[]} */
  const tracks = [];
  let totalItems = 0;
  for (let ti = 0; ti < timeline.tracks.length; ti += 1) {
    const tr = timeline.tracks[ti];
    const type = tr?.type === 'audio' ? 'audio' : tr?.type === 'video' ? 'video' : null;
    if (!type) return { ok: false, error: `track ${ti + 1}: invalid type` };
    const items = Array.isArray(tr?.items) ? tr.items : [];
    /** @type {any[]} */
    const outItems = [];
    for (let ii = 0; ii < items.length; ii += 1) {
      const it = items[ii];
      const mediaPath = it?.mediaPath;
      const ts = Number(it?.timelineStartSec);
      const te = Number(it?.timelineEndSec);
      const si = Number(it?.sourceInSec);
      const so = Number(it?.sourceOutSec);
      if (typeof mediaPath !== 'string' || !mediaPath.trim()) {
        return { ok: false, error: `track ${ti + 1} item ${ii + 1}: mediaPath is required` };
      }
      if (!Number.isFinite(ts) || !Number.isFinite(te) || te <= ts || ts < 0) {
        return { ok: false, error: `track ${ti + 1} item ${ii + 1}: invalid timeline range` };
      }
      if (te > durationSec + 0.05) {
        return { ok: false, error: `track ${ti + 1} item ${ii + 1}: ends after timeline duration` };
      }
      if (!Number.isFinite(si) || !Number.isFinite(so) || so <= si || si < 0) {
        return { ok: false, error: `track ${ti + 1} item ${ii + 1}: invalid source in/out` };
      }
      outItems.push({
        id: typeof it?.id === 'string' && it.id ? it.id : `item-${ti}-${ii}`,
        mediaPath: mediaPath.trim(),
        timelineStartSec: ts,
        timelineEndSec: te,
        sourceInSec: si,
        sourceOutSec: so,
      });
      totalItems += 1;
    }
    tracks.push({
      id: typeof tr?.id === 'string' && tr.id ? tr.id : `track-${ti}`,
      type,
      name: typeof tr?.name === 'string' ? tr.name : undefined,
      items: outItems,
    });
  }
  if (totalItems === 0) {
    return { ok: false, error: 'timeline has no items to export' };
  }

  return {
    ok: true,
    outputPath: outputPath.trim(),
    timeline: { durationSec, tracks },
    settings,
  };
}

module.exports = { validateExportTimelineRequest };

