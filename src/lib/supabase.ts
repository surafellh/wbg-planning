import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
/** Demo or Live: every request carries the space it belongs to; the database reads and writes only that space. Live is the default for everyone; Demo opens with ?space=demo or the switch in the menu. The storage key is versioned so an old stored 'demo' choice does not keep people in Demo. */
export type Space = 'live' | 'demo';
export const SPACE: Space = (() => { try { const q = new URLSearchParams(location.search).get('space'); if (q === 'demo' || q === 'live') localStorage.setItem('wbg.space.v2', q); return localStorage.getItem('wbg.space.v2') === 'demo' ? 'demo' : 'live'; } catch { return 'live'; } })();
export function setSpace(s: Space) { try { localStorage.setItem('wbg.space.v2', s); } catch { /* ignore */ } location.href = '/planning/today'; }
/** The HR view shows everyone's results. It is asked for on purpose, lasts for this browser tab, and the database grants it only to HR. */
export const HR_VIEW: boolean = (() => { try { return sessionStorage.getItem('wbg.hr') === '1'; } catch { return false; } })();
export function setHrView(on: boolean) { try { if (on) sessionStorage.setItem('wbg.hr', '1'); else sessionStorage.removeItem('wbg.hr'); } catch { /* ignore */ } location.href = on ? '/planning/insights/people' : '/planning/today'; }
export const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true }, global: { headers: { 'x-space': SPACE, ...(HR_VIEW ? { 'x-view': 'hr' } : {}) } } });

/** Read a whole table (pages of 1000 rows). */
export async function fetchAll(table: string, order = 'id'): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').order(order).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Read a whole set-returning database function (pages of 1000 rows). */
export async function fetchAllRpc(fn: string): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.rpc(fn).range(from, from + 999);
    if (error) throw new Error(`${fn}: ${error.message}`);
    out.push(...((data as any[]) || []));
    if (!data || (data as any[]).length < 1000) break;
  }
  return out;
}

export async function must<T>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}
