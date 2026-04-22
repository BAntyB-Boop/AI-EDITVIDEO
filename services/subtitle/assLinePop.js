const FONT_BY_LANG = {
  th: 'Noto Sans Thai',
  en: 'Noto Sans',
};

function escapeAssText(raw) {
  const s = String(raw ?? '').replace(/\r?\n/g, ' ');
  return s.replace(/\\/g, '\\\\').replace(/{/g, '\\{').replace(/}/g, '\\}');
}

function formatAssTime(seconds) {
  const t = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const cs = Math.round((t - Math.floor(t)) * 100);
  const csClamped = Math.min(99, Math.max(0, cs));
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(csClamped).padStart(2, '0')}`;
}

/**
 * Build ASS with bottom-centered “line pop” emphasis (scale pulse).
 * @param {{ language: 'th'|'en'; segments: Array<{ start: number; end: number; text: string }> }} opts
 */
function buildAssLinePop(opts) {
  const language = opts.language === 'th' ? 'th' : 'en';
  const font = FONT_BY_LANG[language];
  const segments = Array.isArray(opts.segments) ? opts.segments : [];

  const header = [
    '[Script Info]',
    'Title: reel-subs',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'PlayResX: 1080',
    'PlayResY: 1920',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${font},56,&H00FFFFFF,&H000000FF,&H80000000,&H80000000,0,0,0,0,100,100,0,0,1,3,2,2,80,80,140,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ].join('\n');

  const popPrefix = '{\\an2\\fad(90,0)\\t(0,120,\\fscx118\\fscy118)\\t(120,280,\\fscx100\\fscy100)}';

  const lines = segments
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start && String(s.text || '').trim())
    .map((s) => {
      const text = escapeAssText(s.text);
      return `Dialogue: 0,${formatAssTime(s.start)},${formatAssTime(s.end)},Default,,0,0,0,,${popPrefix}${text}`;
    });

  return `${header}\n${lines.join('\n')}\n`;
}

module.exports = { buildAssLinePop, FONT_BY_LANG };
