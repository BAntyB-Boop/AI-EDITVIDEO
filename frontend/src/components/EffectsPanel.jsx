import { useMemo, useState } from 'react';
import { EFFECT_CATALOG, getCatalogItem, newEffect, presets, sanitizeEffectParams } from '../effects/registry.js';

function groupByCategory(items) {
  /** @type {Record<string, any[]>} */
  const map = {};
  for (const it of items) {
    const key = it.category || 'Other';
    map[key] = map[key] || [];
    map[key].push(it);
  }
  return map;
}

function Control({ control, value, onChange, onPickFile, disabled }) {
  if (control.kind === 'slider') {
    return (
      <label className="block text-xs text-slate-400">
        {control.label}
        <div className="mt-1 flex items-center gap-2">
          <input
            type="range"
            min={control.min}
            max={control.max}
            step={control.step}
            value={Number(value)}
            disabled={disabled}
            onChange={(e) => onChange(Number(e.target.value))}
            className="h-2 flex-1 cursor-pointer accent-indigo-500 disabled:opacity-40"
          />
          <input
            type="number"
            min={control.min}
            max={control.max}
            step={control.step}
            value={Number(value)}
            disabled={disabled}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 disabled:opacity-40"
          />
        </div>
      </label>
    );
  }

  if (control.kind === 'select') {
    return (
      <label className="block text-xs text-slate-400">
        {control.label}
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 disabled:opacity-40"
        >
          {control.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (control.kind === 'file') {
    return (
      <div className="space-y-1">
        <p className="text-xs text-slate-400">{control.label}</p>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={value || ''}
            readOnly
            className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={onPickFile}
            className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            Choose
          </button>
        </div>
      </div>
    );
  }

  return null;
}

export default function EffectsPanel({ effects, onChange, busy, onPickLutFile }) {
  const [query, setQuery] = useState('');
  const catalogFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EFFECT_CATALOG;
    return EFFECT_CATALOG.filter((e) => e.label.toLowerCase().includes(q) || e.category.toLowerCase().includes(q));
  }, [query]);

  const groups = useMemo(() => groupByCategory(catalogFiltered), [catalogFiltered]);
  const presetList = useMemo(() => presets(), []);

  return (
    <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Effects</h3>
        <div className="flex gap-1">
          <select
            disabled={busy}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 disabled:opacity-40"
            defaultValue=""
            onChange={(e) => {
              const id = e.target.value;
              if (!id) return;
              const p = presetList.find((x) => x.id === id);
              if (!p) return;
              onChange(p.build());
              e.target.value = '';
            }}
            title="Presets"
          >
            <option value="">Preset…</option>
            {presetList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || effects.length === 0}
            onClick={() => onChange([])}
            className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            Clear
          </button>
        </div>
      </div>

      <input
        value={query}
        disabled={busy}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search effects…"
        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 placeholder:text-slate-600 disabled:opacity-40"
      />

      <div className="space-y-2">
        {Object.entries(groups).map(([cat, items]) => (
          <div key={cat}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">{cat}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {items.map((it) => (
                <button
                  key={it.type}
                  type="button"
                  disabled={busy}
                  onClick={() => onChange([...effects, newEffect(it.type)])}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                  title={it.label}
                >
                  + {it.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {effects.length === 0 ? (
        <p className="rounded border border-dashed border-slate-800 bg-slate-950/40 px-3 py-3 text-sm text-slate-500">
          No effects yet. Add one from the catalog above.
        </p>
      ) : (
        <ul className="space-y-2">
          {effects.map((fx, idx) => {
            const item = getCatalogItem(fx.type);
            const label = item?.label || fx.type;
            return (
              <li key={fx.id} className="rounded border border-slate-800 bg-slate-950/70 p-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex min-w-0 flex-1 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={fx.enabled !== false}
                      disabled={busy}
                      onChange={(e) => {
                        const next = [...effects];
                        next[idx] = { ...next[idx], enabled: e.target.checked };
                        onChange(next);
                      }}
                      className="h-4 w-4 accent-indigo-500"
                    />
                    <span className="truncate text-sm text-slate-100">{label}</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy || idx === 0}
                      onClick={() => {
                        const next = [...effects];
                        const [x] = next.splice(idx, 1);
                        next.splice(idx - 1, 0, x);
                        onChange(next);
                      }}
                      className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-30"
                      title="Move up"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={busy || idx === effects.length - 1}
                      onClick={() => {
                        const next = [...effects];
                        const [x] = next.splice(idx, 1);
                        next.splice(idx + 1, 0, x);
                        onChange(next);
                      }}
                      className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-30"
                      title="Move down"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onChange(effects.filter((e) => e.id !== fx.id))}
                      className="rounded border border-slate-700 px-2 py-1 text-xs text-rose-300 hover:bg-rose-950/40 disabled:opacity-40"
                      title="Remove"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {item?.controls?.length ? (
                  <div className="mt-2 space-y-2">
                    {item.controls.map((c) => (
                      <Control
                        key={c.key}
                        control={c}
                        disabled={busy}
                        value={fx.params?.[c.key] ?? item.defaultParams?.[c.key]}
                        onPickFile={
                          c.kind === 'file' && fx.type === 'color.lut3d'
                            ? async () => {
                                const picked = await onPickLutFile?.();
                                if (!picked) return;
                                const next = [...effects];
                                next[idx] = sanitizeEffectParams({
                                  ...next[idx],
                                  params: { ...(next[idx].params || {}), [c.key]: picked },
                                });
                                onChange(next);
                              }
                            : undefined
                        }
                        onChange={(v) => {
                          const next = [...effects];
                          next[idx] = sanitizeEffectParams({
                            ...next[idx],
                            params: { ...(next[idx].params || {}), [c.key]: v },
                          });
                          onChange(next);
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

