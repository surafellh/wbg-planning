import { useEffect, useState } from 'react';

/** Daily sport time for every employee: two 5-minute exercise and eye-rest breaks (Monday to Saturday). */
export const SPORT_TIMES = [{ h: 10, m: 30 }, { h: 16, m: 0 }];
export const SPORT_MINUTES = 5;

const pad = (n: number) => String(n).padStart(2, '0');
const label = (s: { h: number; m: number }) => `${s.h % 12 || 12}:${pad(s.m)} ${s.h < 12 ? 'am' : 'pm'}`;
const isWorkday = (d: Date) => d.getDay() !== 0; // Sunday off

/** Re-renders every 30 seconds so the card and banner follow the clock. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(id); }, []);
  return now;
}

/** The break that is running now, if any. */
function current(now: Date) {
  if (!isWorkday(now)) return null;
  const mins = now.getHours() * 60 + now.getMinutes();
  return SPORT_TIMES.find(s => mins >= s.h * 60 + s.m && mins < s.h * 60 + s.m + SPORT_MINUTES) || null;
}

/** The next break still to come today, if any. */
function next(now: Date) {
  if (!isWorkday(now)) return null;
  const mins = now.getHours() * 60 + now.getMinutes();
  return SPORT_TIMES.find(s => s.h * 60 + s.m > mins) || null;
}

function until(now: Date, s: { h: number; m: number }) {
  const d = s.h * 60 + s.m - (now.getHours() * 60 + now.getMinutes());
  return d >= 60 ? `in ${Math.floor(d / 60)} h ${d % 60 ? (d % 60) + ' min' : ''}`.trim() : `in ${d} min`;
}

/** Card on the Today page. */
export function SportCard() {
  const now = useNow(); const on = current(now); const nx = next(now);
  return <section className="lsec"><h3>Sport time · {SPORT_TIMES.map(label).join(' and ')}</h3>
    <div className="lcard row" style={{ gap: 16, alignItems: 'center', ...(on ? { borderColor: 'var(--accent)' } : {}) }}>
      <span style={{ fontSize: 30 }} aria-hidden>🏃</span>
      <span style={{ flex: 1 }}>
        <b>{on ? `It's sport time now — ${SPORT_MINUTES} minutes` : !isWorkday(now) ? 'No sport time today — enjoy your Sunday' : nx ? `Next break at ${label(nx)} (${until(now, nx)})` : `Today's breaks are done — well done`}</b>
        <div className="mini">Every workday, everyone takes {SPORT_MINUTES} minutes at {SPORT_TIMES.map(label).join(' and ')}: stand up, stretch, walk a little, and rest your eyes away from the screen.</div>
      </span>
    </div></section>;
}

/** Banner shown on every page while a break is running; it can be closed for that break. */
export function SportBanner() {
  const now = useNow(); const on = current(now);
  const key = on ? `sport-${now.toDateString()}-${on.h}${on.m}` : '';
  const [closed, setClosed] = useState<string>('');
  useEffect(() => { if (!key) return; try { if (sessionStorage.getItem(key)) setClosed(key); } catch { /* storage not available */ } }, [key]);
  if (!on || closed === key) return null;
  const close = () => { setClosed(key); try { sessionStorage.setItem(key, '1'); } catch { /* storage not available */ } };
  return <div className="banner" role="status" style={{ margin: '12px 28px 0' }}>
    🏃 <b>Sport time ({label(on)})</b> — take {SPORT_MINUTES} minutes: stand up, stretch and rest your eyes. <button className="btn sm" onClick={close}>Done</button>
  </div>;
}
