/* Ethiopian calendar and clock, for display only. Everything is stored in Gregorian (ISO dates, UTC timestamps);
   these helpers turn it into what people at WBG read: Ethiopian dates (e.g. "Tahsas 7, 2019") and Ethiopian time
   (e.g. "8:00 day" for 2:00 PM). Addis Ababa is UTC+3 all year. */

export const ET_MONTHS = ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miyazya', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'];
const ET_OFFSET = 1723856; // Julian day number offset of the Ethiopian (Amete Mihret) era
const EAT = 3 * 3600e3;

export type EtDate = { y: number; m: number; d: number };

function jdnOfUtcDay(t: number) { return Math.floor(t / 864e5) + 2440588; } // 1970-01-01 = JDN 2440588
/** Ethiopian date of a Gregorian calendar day (Date at UTC midnight, or any instant read as a UTC day). */
export function toEthDay(d: Date): EtDate {
  const jdn = jdnOfUtcDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const r = (jdn - ET_OFFSET) % 1461, n = (r % 365) + 365 * Math.floor(r / 1460);
  const y = 4 * Math.floor((jdn - ET_OFFSET) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);
  return { y, m: Math.floor(n / 30) + 1, d: (n % 30) + 1 };
}
/** Gregorian Date (UTC midnight) of an Ethiopian date. */
export function fromEth(y: number, m: number, d: number): Date {
  const jdn = ET_OFFSET + 365 + 365 * (y - 1) + Math.floor(y / 4) + 30 * m + d - 31;
  return new Date((jdn - 2440588) * 864e5);
}
export const isEthLeap = (y: number) => (y + 1) % 4 === 0;
export const daysInEthMonth = (y: number, m: number) => (m < 13 ? 30 : isEthLeap(y) ? 6 : 5);

/** Parse what the database gives: 'YYYY-MM-DD' (a calendar day) or a full timestamp (an instant, read in Addis Ababa time). */
function parse(v: string | Date | null | undefined): { day: Date; at: Date | null } | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : { day: new Date(v.getTime() + EAT), at: v };
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const d = new Date(s + 'T00:00:00Z'); return isNaN(d.getTime()) ? null : { day: d, at: null }; }
  const t = new Date(s); if (isNaN(t.getTime())) return null;
  return { day: new Date(t.getTime() + EAT), at: t };
}

/** "Tahsas 7, 2019" — or "Tahsas 7" with year:false, "Tah 7" with short:true. */
export function etDate(v: string | Date | null | undefined, o: { year?: boolean; short?: boolean } = {}): string {
  const p = parse(v); if (!p) return '';
  const e = toEthDay(p.day); const mn = o.short ? ET_MONTHS[e.m - 1].slice(0, 3) : ET_MONTHS[e.m - 1];
  return o.year === false ? `${mn} ${e.d}` : `${mn} ${e.d}, ${e.y}`;
}
/** Ethiopian clock: the day starts at 6 AM, so 2:00 PM is 8:00 in the day. */
export function etTime(v: string | Date | null | undefined): string {
  const p = parse(v); if (!p || !p.at) return '';
  const l = new Date(p.at.getTime() + EAT); const h = l.getUTCHours(), mi = l.getUTCMinutes();
  return etClock(h, mi);
}
/** Ethiopian clock for an Addis Ababa hour (0–23). */
export function etClock(h: number, mi = 0): string {
  const eh = ((h + 6) % 12) || 12;
  const part = h >= 6 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'day' : h >= 18 ? 'evening' : 'night';
  return `${eh}:${String(mi).padStart(2, '0')} ${part}`;
}
/** Date and time: "Tahsas 7, 2019 · 8:00 day". */
export function etDateTime(v: string | Date | null | undefined, o: { year?: boolean } = {}): string {
  const d = etDate(v, o); const t = etTime(v); return t ? `${d} · ${t}` : d;
}
/** The Gregorian date, for a hover tip: "16 Dec 2026" (with the time if it is an instant). */
export function gregTip(v: string | Date | null | undefined): string | undefined {
  const p = parse(v); if (!p) return undefined;
  const g = p.day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (!p.at) return `Gregorian: ${g}`;
  const l = new Date(p.at.getTime() + EAT); const h = l.getUTCHours();
  return `Gregorian: ${g}, ${h % 12 || 12}:${String(l.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
/** Today as an Ethiopian date (Addis Ababa). */
export const etToday = () => toEthDay(new Date(Date.now() + EAT));
/** Gregorian 'YYYY-MM-DD' of an Ethiopian date. */
export const isoOfEth = (y: number, m: number, d: number) => fromEth(y, m, d).toISOString().slice(0, 10);

/** Fiscal year label. The fiscal year runs Hamle 1 to Sene 30 and is named by the Ethiopian year it ends in:
    '2026/27' (8 July 2026 – 7 July 2027) → 'FY 2019 E.C.' */
export function fyEth(fy: string): number { return parseInt(fy.slice(0, 4), 10) - 7; }
export const fyLabel = (fy: string) => `FY ${fyEth(fy)} E.C.`;

/** Read a date typed in Ethiopian form and return the Gregorian 'YYYY-MM-DD' to store.
    Accepts "Tahsas 7, 2019", "7 Tahsas 2019", "Tah 7" (this year), "7/4/2019" (day/month/year, E.C.),
    and an ISO Gregorian date "2026-12-16" as it is. Returns null for an empty box, undefined when it cannot be read. */
export function parseEt(text: string, defaultYear = etToday().y): string | null | undefined {
  const s = text.trim(); if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isNaN(Date.parse(s)) ? undefined : s;
  const ok = (y: number, m: number, d: number) => m >= 1 && m <= 13 && d >= 1 && d <= daysInEthMonth(y, m) ? isoOfEth(y, m, d) : undefined;
  const num = s.match(/^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{4}))?$/);
  if (num) return ok(num[3] ? +num[3] : defaultYear, +num[2], +num[1]);
  const words = s.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  const mi = words.findIndex(w => /[a-z]/i.test(w)); if (mi < 0) return undefined;
  const w = words[mi].toLowerCase(); const m = ET_MONTHS.findIndex(n => n.toLowerCase().startsWith(w.slice(0, 3))) + 1; if (!m) return undefined;
  const nums = words.filter((_, i) => i !== mi).map(Number).filter(n => !isNaN(n));
  const d = nums.find(n => n <= 30), y = nums.find(n => n > 1000) ?? defaultYear;
  return d == null ? undefined : ok(y, m, d);
}
