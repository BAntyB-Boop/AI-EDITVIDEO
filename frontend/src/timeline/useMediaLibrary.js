import { useCallback, useMemo, useState } from 'react';

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function useMediaLibrary() {
  const [assets, setAssets] = useState([]);

  const assetsById = useMemo(() => {
    /** @type {Record<string, any>} */
    const map = {};
    for (const a of assets) map[a.id] = a;
    return map;
  }, [assets]);

  const addAssets = useCallback((items) => {
    const rows = Array.isArray(items) ? items : [];
    setAssets((prev) => {
      const next = [...prev];
      const existingPaths = new Set(next.map((x) => x.path));
      for (const it of rows) {
        const p = typeof it?.path === 'string' ? it.path : '';
        const name = typeof it?.name === 'string' ? it.name : p;
        if (!p || existingPaths.has(p)) continue;
        existingPaths.add(p);
        next.push({ id: uuid(), path: p, name, durationSec: null, width: null, height: null, fps: null });
      }
      return next;
    });
  }, []);

  const setAssetMeta = useCallback((id, patch) => {
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        return { ...a, ...patch };
      })
    );
  }, []);

  return { assets, assetsById, addAssets, setAssetMeta };
}

