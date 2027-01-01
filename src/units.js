// Lengths are stored in metres. This module shows and reads them in the project's unit:
// metres, or feet and inches.

/** Set by the app to read the open project's unit ('m' or 'ft'). */
export const units = { get: () => 'm', step: () => 0, snap: () => true };   // `step` 0 means the unit's usual grid
const FT = 0.3048, IN = 0.0254;
const imperial = () => units.get() === 'ft';
const FRAC = { 1: '¼', 2: '½', 3: '¾' };

/** Feet and inches to the nearest quarter inch: 3.81 → 12' 6". */
export function feetInches(m) {
  let q = Math.round(Math.abs(m) / IN * 4);        // quarter inches
  const sign = m < 0 && q ? '-' : '';
  const ft = Math.floor(q / 48); q -= ft * 48;
  const inch = Math.floor(q / 4), f = q % 4;
  return `${sign}${ft}' ${inch}${FRAC[f] ?? ''}"`;
}

/** A length for display. `unit: false` leaves the " m" off in metric (feet and inches always carry their marks). */
export function fmtLen(m, { digits = 2, unit = true } = {}) {
  if (imperial()) return feetInches(m);
  return m.toFixed(digits) + (unit ? ' m' : '');
}

/** Two or three sizes together: "0.60 × 0.41 m" or "2' 0" × 1' 4"". */
export function fmtDims(...sizes) {
  if (imperial()) return sizes.map(feetInches).join(' × ');
  return sizes.map((s) => s.toFixed(2)).join(' × ') + ' m';
}

export function fmtArea(m2) {
  return imperial() ? Math.round(m2 * 10.7639).toLocaleString('en-US') + ' sq ft' : m2.toFixed(1) + ' m²';
}

/** A short length such as a step height: centimetres or inches. */
export function fmtSmall(m) {
  return imperial() ? (m / IN).toFixed(1).replace(/\.0$/, '') + ' in' : (m * 100).toFixed(1) + ' cm';
}

/** The unit's name for a field label. */
export const unitLabel = () => (imperial() ? 'ft-in' : 'm');

/** The grid's spacing: the project's own, or else 10 cm, or 6 inches. */
export const gridStep = () => units.step() || (imperial() ? FT / 2 : 0.1);
/** The plan's snapping step: the grid, or a millimetre when snapping is off. */
export const grid = () => (units.snap() ? gridStep() : 0.001);

const number = (s) => {
  // "6 1/2", "1/2", "6.5", "6½"
  s = s.trim().replace(/¼/, ' 1/4').replace(/½/, ' 1/2').replace(/¾/, ' 3/4').trim();
  const m = /^(\d+(?:\.\d+)?|\.\d+)?\s*(?:(\d+)\s*\/\s*(\d+))?$/.exec(s);
  if (!m || (m[1] == null && m[2] == null)) return NaN;
  return (m[1] ? +m[1] : 0) + (m[2] ? +m[2] / +m[3] : 0);
};

/**
 * Read what a person typed as a length, in metres; NaN if it cannot be read.
 * Accepts 3.5, 3.5m, 350cm, 12' 6", 12'6 1/2", 12 6 (feet then inches), 150", 12.5ft, 3/4 (inches).
 * A bare number is metres or feet according to the project's unit.
 */
export function parseLen(text) {
  let s = String(text).trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”]|''/g, '"').replace(/,/g, '.');
  if (!s) return NaN;
  s = s.replace(/[¼½¾]/g, (c) => ` ${{ '¼': '1/4', '½': '1/2', '¾': '3/4' }[c]}`).trim();
  const neg = s.startsWith('-'); if (neg) s = s.slice(1).trim();
  let v;
  const metric = /^([\d.]+)\s*(mm|cm|m)$/.exec(s);
  if (metric) v = +metric[1] * { mm: 0.001, cm: 0.01, m: 1 }[metric[2]];
  else if (/['"]|ft|in/.test(s)) {
    const m = /^(?:(.+?)\s*(?:'|ft|feet))?\s*-?\s*(?:(.+?)\s*(?:"|in|inches)?)?$/.exec(s);
    const ft = m?.[1] != null ? number(m[1]) : 0, inch = m?.[2] ? number(m[2]) : 0;
    v = ft * FT + inch * IN;
  } else if (imperial() && /^\d+(\.\d+)?[\s-]+[\d\s/.]+$/.test(s)) {
    const [ft, ...rest] = s.split(/[\s-]+/);
    v = +ft * FT + number(rest.join(' ')) * IN;
  } else if (imperial() && /^\d+\s*\/\s*\d+$/.test(s)) v = number(s) * IN;   // a bare fraction is inches: 3/4
  else v = parseFloat(s) * (imperial() ? FT : 1);
  return Number.isFinite(v) ? (neg ? -v : v) : NaN;
}
