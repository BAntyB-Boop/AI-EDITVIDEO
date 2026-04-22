function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createEmptyTimeline() {
  return {
    durationSec: 0,
    tracks: [
      { id: uuid(), type: 'video', name: 'V1', items: [] },
      { id: uuid(), type: 'audio', name: 'A1', items: [] },
    ],
  };
}

export function buildAssetsById(assets) {
  /** @type {Record<string, any>} */
  const map = {};
  for (const a of assets) map[a.id] = a;
  return map;
}

export function computeTimelineDurationSec(timeline, assetsById) {
  let maxEnd = 0;
  for (const tr of timeline.tracks) {
    for (const it of tr.items) {
      maxEnd = Math.max(maxEnd, Number(it.timelineEndSec) || 0);
    }
  }
  if (!Number.isFinite(maxEnd)) maxEnd = 0;
  // Ensure it can at least cover items; asset durations don't matter here.
  return Math.max(0, maxEnd, Number(timeline.durationSec) || 0);
}

export function addTrack(timeline, type) {
  const next = structuredClone(timeline);
  const idx = next.tracks.filter((t) => t.type === type).length + 1;
  next.tracks.push({ id: uuid(), type, name: `${type === 'video' ? 'V' : 'A'}${idx}`, items: [] });
  return next;
}

export function removeTrack(timeline, trackId) {
  const next = structuredClone(timeline);
  next.tracks = next.tracks.filter((t) => t.id !== trackId);
  return next;
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

export function canPlaceItemOnTrack(track, startSec, endSec, ignoreItemId = null) {
  for (const it of track.items) {
    if (ignoreItemId && it.id === ignoreItemId) continue;
    if (overlaps(startSec, endSec, it.timelineStartSec, it.timelineEndSec)) return false;
  }
  return true;
}

export function insertClipAtPlayhead(timeline, assetsById, trackId, mediaId, playheadSec) {
  const asset = assetsById[mediaId];
  if (!asset) return { ok: false, error: 'Media not found' };
  const dur = Number(asset.durationSec);
  if (!Number.isFinite(dur) || dur <= 0) return { ok: false, error: 'Media duration unknown' };

  const next = structuredClone(timeline);
  const tr = next.tracks.find((t) => t.id === trackId);
  if (!tr) return { ok: false, error: 'Track not found' };

  const start = Math.max(0, Number(playheadSec) || 0);
  const end = start + dur;
  if (!canPlaceItemOnTrack(tr, start, end)) return { ok: false, error: 'Clip overlaps another item on the same track' };

  tr.items.push({
    id: uuid(),
    mediaId,
    timelineStartSec: start,
    timelineEndSec: end,
    sourceInSec: 0,
    sourceOutSec: dur,
  });
  tr.items.sort((a, b) => a.timelineStartSec - b.timelineStartSec);

  next.durationSec = computeTimelineDurationSec(next, assetsById);
  return { ok: true, timeline: next };
}

export function findItem(timeline, itemId) {
  for (const tr of timeline.tracks) {
    const idx = tr.items.findIndex((x) => x.id === itemId);
    if (idx >= 0) return { trackId: tr.id, trackType: tr.type, item: tr.items[idx], itemIndex: idx };
  }
  return null;
}

export function updateItemTiming(timeline, assetsById, itemId, patch) {
  const next = structuredClone(timeline);
  const found = findItem(next, itemId);
  if (!found) return { ok: false, error: 'Item not found' };

  const tr = next.tracks.find((t) => t.id === found.trackId);
  if (!tr) return { ok: false, error: 'Track not found' };
  const it = tr.items.find((x) => x.id === itemId);
  if (!it) return { ok: false, error: 'Item not found' };

  const asset = assetsById[it.mediaId];
  const assetDur = Number(asset?.durationSec);

  const srcIn = Number(patch.sourceInSec ?? it.sourceInSec);
  const srcOut = Number(patch.sourceOutSec ?? it.sourceOutSec);
  if (!Number.isFinite(srcIn) || !Number.isFinite(srcOut) || srcIn < 0 || srcOut <= srcIn) {
    return { ok: false, error: 'Invalid source in/out' };
  }
  if (Number.isFinite(assetDur) && srcOut > assetDur + 0.001) {
    return { ok: false, error: 'Source out exceeds media duration' };
  }

  const start = Number(patch.timelineStartSec ?? it.timelineStartSec);
  if (!Number.isFinite(start) || start < 0) return { ok: false, error: 'Invalid timeline start' };
  const dur = srcOut - srcIn;
  const end = start + dur;

  if (!canPlaceItemOnTrack(tr, start, end, itemId)) return { ok: false, error: 'Overlaps another item on the same track' };

  it.sourceInSec = srcIn;
  it.sourceOutSec = srcOut;
  it.timelineStartSec = start;
  it.timelineEndSec = end;
  tr.items.sort((a, b) => a.timelineStartSec - b.timelineStartSec);
  next.durationSec = computeTimelineDurationSec(next, assetsById);
  return { ok: true, timeline: next };
}

export function deleteItem(timeline, assetsById, itemId) {
  const next = structuredClone(timeline);
  for (const tr of next.tracks) {
    const before = tr.items.length;
    tr.items = tr.items.filter((x) => x.id !== itemId);
    if (tr.items.length !== before) {
      next.durationSec = computeTimelineDurationSec(next, assetsById);
      return { ok: true, timeline: next };
    }
  }
  return { ok: false, error: 'Item not found' };
}

export function splitItemAtPlayhead(timeline, assetsById, itemId, playheadSec) {
  const next = structuredClone(timeline);
  const found = findItem(next, itemId);
  if (!found) return { ok: false, error: 'Item not found' };

  const tr = next.tracks.find((t) => t.id === found.trackId);
  if (!tr) return { ok: false, error: 'Track not found' };
  const it = tr.items.find((x) => x.id === itemId);
  if (!it) return { ok: false, error: 'Item not found' };

  const ph = Number(playheadSec);
  if (!Number.isFinite(ph)) return { ok: false, error: 'Invalid playhead' };
  if (!(ph > it.timelineStartSec + 0.001 && ph < it.timelineEndSec - 0.001)) {
    return { ok: false, error: 'Playhead not inside item' };
  }
  const leftDur = ph - it.timelineStartSec;
  const srcCut = it.sourceInSec + leftDur;

  const left = {
    ...it,
    id: uuid(),
    timelineEndSec: ph,
    sourceOutSec: srcCut,
  };
  const right = {
    ...it,
    id: uuid(),
    timelineStartSec: ph,
    timelineEndSec: it.timelineEndSec,
    sourceInSec: srcCut,
  };

  // Replace item with two parts.
  tr.items = tr.items.filter((x) => x.id !== itemId);
  if (!canPlaceItemOnTrack(tr, left.timelineStartSec, left.timelineEndSec) || !canPlaceItemOnTrack(tr, right.timelineStartSec, right.timelineEndSec)) {
    return { ok: false, error: 'Split would overlap items' };
  }
  tr.items.push(left, right);
  tr.items.sort((a, b) => a.timelineStartSec - b.timelineStartSec);
  next.durationSec = computeTimelineDurationSec(next, assetsById);
  return { ok: true, timeline: next, leftId: left.id, rightId: right.id };
}

export function setTimelineDurationFromAssets(timeline, assets) {
  // Initial convenience: if timeline empty, use the max imported duration.
  const next = structuredClone(timeline);
  const hasAnyItems = next.tracks.some((t) => t.items.length > 0);
  if (hasAnyItems) return next;
  const maxDur = Math.max(0, ...assets.map((a) => Number(a.durationSec) || 0));
  next.durationSec = maxDur || next.durationSec || 0;
  return next;
}

