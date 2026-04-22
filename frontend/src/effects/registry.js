function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export const EFFECT_CATALOG = [
  {
    type: 'color.eq',
    label: 'Color Correction (Brightness/Contrast/Saturation)',
    category: 'Color',
    defaultParams: { brightness: 0, contrast: 1, saturation: 1 },
    controls: [
      { key: 'brightness', label: 'Brightness', kind: 'slider', min: -1, max: 1, step: 0.01 },
      { key: 'contrast', label: 'Contrast', kind: 'slider', min: 0, max: 2, step: 0.01 },
      { key: 'saturation', label: 'Saturation', kind: 'slider', min: 0, max: 3, step: 0.01 },
    ],
  },
  {
    type: 'color.hue',
    label: 'Hue',
    category: 'Color',
    defaultParams: { degrees: 0 },
    controls: [{ key: 'degrees', label: 'Hue (deg)', kind: 'slider', min: -180, max: 180, step: 1 }],
  },
  {
    type: 'color.lut3d',
    label: 'LUT (3D .cube)',
    category: 'Color',
    defaultParams: { path: '' },
    controls: [{ key: 'path', label: 'LUT file', kind: 'file', accept: '.cube' }],
  },
  {
    type: 'stylize.blur',
    label: 'Blur',
    category: 'Stylize',
    defaultParams: { sigma: 1.5 },
    controls: [{ key: 'sigma', label: 'Sigma', kind: 'slider', min: 0, max: 50, step: 0.1 }],
  },
  {
    type: 'stylize.sharpen',
    label: 'Sharpen',
    category: 'Stylize',
    defaultParams: { amount: 0.8 },
    controls: [{ key: 'amount', label: 'Amount', kind: 'slider', min: 0, max: 5, step: 0.05 }],
  },
  {
    type: 'stylize.vignette',
    label: 'Vignette',
    category: 'Stylize',
    defaultParams: { angle: 0 },
    controls: [{ key: 'angle', label: 'Angle', kind: 'slider', min: 0, max: 6.283, step: 0.01 }],
  },
  {
    type: 'transform.rotate90',
    label: 'Rotate 90°',
    category: 'Transform',
    defaultParams: { dir: 'cw' },
    controls: [
      {
        key: 'dir',
        label: 'Direction',
        kind: 'select',
        options: [
          { value: 'cw', label: 'Clockwise' },
          { value: 'ccw', label: 'Counter-clockwise' },
        ],
      },
    ],
  },
  {
    type: 'audio.volume',
    label: 'Volume',
    category: 'Audio',
    defaultParams: { gain: 1 },
    controls: [{ key: 'gain', label: 'Gain', kind: 'slider', min: 0, max: 10, step: 0.05 }],
  },
  {
    type: 'audio.loudnorm',
    label: 'Normalize (loudnorm)',
    category: 'Audio',
    defaultParams: {},
    controls: [],
  },
];

export function getCatalogItem(type) {
  return EFFECT_CATALOG.find((e) => e.type === type) || null;
}

export function newEffect(type) {
  const item = getCatalogItem(type);
  const id =
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `fx-${Date.now()}`;
  return {
    id,
    type,
    enabled: true,
    scope: 'global',
    params: structuredClone ? structuredClone(item?.defaultParams || {}) : { ...(item?.defaultParams || {}) },
  };
}

export function presets() {
  return [
    {
      id: 'preset-warm',
      label: 'Warm',
      build: () => [
        { ...newEffect('color.eq'), params: { brightness: 0.02, contrast: 1.05, saturation: 1.15 } },
      ],
    },
    {
      id: 'preset-bw',
      label: 'B&W',
      build: () => [{ ...newEffect('color.eq'), params: { brightness: 0, contrast: 1.1, saturation: 0 } }],
    },
    {
      id: 'preset-cinematic',
      label: 'Cinematic',
      build: () => [
        { ...newEffect('color.eq'), params: { brightness: -0.02, contrast: 1.12, saturation: 1.05 } },
        { ...newEffect('stylize.vignette'), params: { angle: 0.2 } },
      ],
    },
  ];
}

export function sanitizeEffectParams(effect) {
  const item = getCatalogItem(effect.type);
  if (!item) return effect;
  const next = { ...effect, params: { ...(effect.params || {}) } };
  for (const c of item.controls) {
    if (c.kind === 'slider') {
      next.params[c.key] = clamp(Number(next.params[c.key] ?? item.defaultParams?.[c.key] ?? 0), c.min, c.max);
    }
  }
  return next;
}

