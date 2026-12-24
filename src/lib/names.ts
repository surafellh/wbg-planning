/** Short forms used in names: G/ = Gebre, W/ = Wolde, H/ = Haile, T/ = Tekle, K/ = Kidane. */
const SHORT: Record<string, string> = { g: 'gebre', w: 'wolde', h: 'haile', t: 'tekle', k: 'kidane' };
export const words = (x: string) => String(x || '').toLowerCase().replace(/(^|[^\p{L}])([gwhtk])\s*\/\s*/gu, (_m, a, b) => a + SHORT[b]).trim().split(/[^\p{L}]+/u).filter(Boolean);
/** How alike two names are: shared words, first name first, small spelling differences allowed. */
export const near = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, 4)) && Math.abs(a.length - b.length) < 3));
export const alike = (a: string, b: string) => { const x = words(a), y = words(b); if (!x.length || !y.length) return 0; let n = 0; x.forEach((w, i) => { if (y.some((v, j) => near(w, v) && (i === j || i > 0))) n += i === 0 ? 1.2 : 1; }); return near(x[0], y[0]) ? n / Math.min(x.length, y.length) : 0; };
