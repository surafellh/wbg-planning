import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
/** Demo or Live: every request carries the space it belongs to; the database reads and writes only that space. Live is the default for everyone; Demo opens with ?space=demo or the switch in the menu. The storage key is versioned so an old stored 'demo' choice does not keep people in Demo. */
export type Space = 'live' | 'demo';
export const SPACE: Space = (() => { try { const q = new URLSearchParams(location.search).get('space'); if (q === 'demo' || q === 'live') localStorage.setItem('wbg.space.v2', q); return localStorage.getItem('wbg.space.v2') === 'demo' ? 'demo' : 'live'; } catch { return 'live'; } })();
export function setSpace(s: Space) { try { localStorage.setItem('wbg.space.v2', s); } catch { /* ignore */ } location.href = '/planning/today'; }
/** The HR view shows everyone's results, the finance view every unit's money. Each is opened on purpose, lasts for this browser tab, and the database grants it only to HR or finance. */
export type Special = 'hr' | 'finance';
export const SPECIAL: Special | null = (() => { try { const v = sessionStorage.getItem('wbg.special'); return v === 'hr' || v === 'finance' ? v : null; } catch { return null; } })();
export const HR_VIEW = SPECIAL === 'hr';
export function openSpecial(v: Special | null) { try { if (v) sessionStorage.setItem('wbg.special', v); else sessionStorage.removeItem('wbg.special'); } catch { /* ignore */ } location.href = v === 'hr' ? '/planning/insights/people' : v === 'finance' ? '/planning/insights/finance' : '/planning/today'; }
export const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true }, global: { headers: { 'x-space': SPACE, ...(SPECIAL ? { 'x-view': SPECIAL } : {}) },
  // the sign-in function accepts only the headers it knows; the view concerns the tables alone
  fetch: (input, init) => { if (!SPECIAL || !String(input instanceof Request ? input.url : input).includes('/functions/v1/')) return fetch(input, init); const h = new Headers(init?.headers); h.delete('x-view'); return fetch(input, { ...init, headers: h }); } } });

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
