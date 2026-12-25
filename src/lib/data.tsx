import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { sb, fetchAll, fetchAllRpc, SPECIAL } from './supabase';
import { asSeenBy, hrScope, financeScope, seenBy, seesAll, type Seen } from './access';
import { setCalendar, lineScope, type LineScope } from './calc';
import { featureOn } from './features';

export const TABLES = ['org_units', 'positions', 'profiles', 'app_settings', 'group_pillars', 'group_goals', 'unit_pillars', 'unit_goals', 'objectives', 'key_results', 'kr_targets', 'kr_plan_links', 'check_ins',
  'projects', 'plan_lines', 'actuals', 'cash_items', 'cash_values', 'activity_plan_lines', 'funds', 'need_priority', 'plan_status', 'rescopes', 'deliverables', 'activities', 'scorecards', 'scorecard_items', 'kpis', 'kpi_values', 'comments', 'notifications', 'position_claims', 'kr_month_targets', 'strategy_statements', 'week_reviews', 'messages', 'pmo_projects', 'cash_actual', 'cash_weekly', 'fund_months', 'need_schedule', 'need_plan', 'pmo_progress', 'project_phases', 'deliverable_files', 'activity_evidence', 'activity_notes', 'pillar_focus', 'unit_size', 'risks', 'risk_reviews'] as const;
const ORDER: Record<string, string> = { app_settings: 'key', cash_values: 'item_id', funds: 'unit_id', need_priority: 'unit_id', plan_status: 'unit_id', kr_targets: 'kr_id', kpi_values: 'kpi_id', kr_plan_links: 'kr_id', kr_month_targets: 'kr_id', strategy_statements: 'unit_id', cash_actual: 'unit_id', cash_weekly: 'unit_id', fund_months: 'unit_id', need_plan: 'unit_id', pmo_progress: 'project_id', project_phases: 'sort', deliverable_files: 'created_at', activity_evidence: 'created_at', activity_notes: 'updated_at', pillar_focus: 'unit_id', unit_size: 'unit_id', risks: 'code', risk_reviews: 'created_at' };
export type Row = Record<string, any>;
/** Tables added by later migrations: loaded when present, empty (and listed in db.missing) when the migration is not applied yet. */
export const OPTIONAL_TABLES = ['ontime_tasks', 'ontime_submissions', 'tracker_task_links', 'position_history', 'plan_changes'] as const;
export type DB = { [K in (typeof TABLES)[number]]: Row[] } & { [K in (typeof OPTIONAL_TABLES)[number]]: Row[] } & { settings: Record<string, any>; cache: Map<string, any>; positions_all: Row[]; missing: string[]; /** whose results this person may see; null = everyone's (see access.ts) */ seen: Seen | null; /** Group Strategy working in its own unit's view */ focus?: boolean };

export type Role = 'super_admin' | 'group_strategy' | 'executive' | 'unit_head' | 'planning_head' | 'finance' | 'dept_head' | 'div_head' | 'employee' | 'none';
export const ROLE_NAME: Record<Role, string> = { super_admin: 'System admin', group_strategy: 'Group Strategy', executive: 'Top management', unit_head: 'Unit head', planning_head: 'Planning head', finance: 'Finance', dept_head: 'Department head', div_head: 'Division head', employee: 'Team member', none: 'Not linked' };
/** The tables the text-only levels above and the unnamed work of other heads are added to. */
const EXTRA = ['objectives', 'key_results', 'kr_targets', 'kr_month_targets', 'check_ins'];
/** What someone is called: an acting head is named as such until a proper head comes. */
export const roleName = (p: Row) => p.acting ? `Acting ${ROLE_NAME[p.role as Role].toLowerCase()}` : ROLE_NAME[p.role as Role];
const RANK: Role[] = ['super_admin', 'group_strategy', 'executive', 'unit_head', 'planning_head', 'finance', 'dept_head', 'div_head', 'employee'];

/** What each role can do (mirrors the database rules; the database is the final check). */
export const CAPS: Record<string, Role[]> = {
  seeGroup: ['super_admin', 'group_strategy', 'executive'],
  editOKR: ['super_admin', 'group_strategy', 'unit_head', 'planning_head', 'dept_head', 'div_head'],
  editPlan: ['super_admin', 'group_strategy', 'unit_head', 'planning_head', 'finance'],
  enterActuals: ['super_admin', 'group_strategy', 'finance'],
  approve: ['super_admin', 'group_strategy'],
  finalApprove: ['super_admin', 'executive'],
  managePeople: ['super_admin', 'group_strategy', 'unit_head', 'dept_head', 'div_head'],
  reports: ['super_admin', 'group_strategy', 'executive', 'unit_head', 'planning_head', 'finance'],
  settings: ['super_admin', 'group_strategy'],
};

type Ctx = {
  db: DB | null; loading: boolean; error: string | null; user: any; reload: (tables?: string[]) => Promise<void>;
  allUnits: boolean; setAllUnits: (v: boolean) => void; scopeKind: ScopeKind; setScopeKind: (k: ScopeKind) => void; scopeUnits: Row[]; scopeLabel: string; me: Row | null; myPositions: Row[]; role: Role; can: (cap: string) => boolean; viewAs: string | null; setViewAs: (id: string | null) => void;
  unit: string | null; setUnit: (id: string) => void; units: Row[]; toast: (m: string) => void; toastMsg: string | null;
  /** department/division heads and team members: what their line may see; null = unit-wide or Group roles */
  line: LineScope | null;
  /** Group Strategy and planning: their own unit, or every unit. HR: their own department, or everyone (the HR view). */
  view: View; setView: (v: 'unit' | 'group') => void; canHr: boolean; canFinance: boolean;
};
export type View = 'own' | 'unit' | 'group' | 'hr' | 'finance';
const C = createContext<Ctx>(null as any);
export const useData = () => useContext(C);

export function DataProvider({ user, children }: { user: any; children: ReactNode }) {
  const [raw, setDb] = useState<DB | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewAs, setViewAs] = useState<string | null>(null);
  const [unitSel, setUnitSel] = useState<string | null>(() => { try { return localStorage.getItem('wbg.unit'); } catch { return null; } });
  const [toastMsg, setToast] = useState<string | null>(null);
  const [allSel, setAllSel] = useState<boolean>(() => { try { return localStorage.getItem('wbg.scope') !== 'unit'; } catch { return true; } });
  const [scopeKind, setKind] = useState<ScopeKind>(() => { try { const k = localStorage.getItem('wbg.scopeKind'); return k === 'business' || k === 'function' ? k : 'all'; } catch { return 'all'; } });

  const [viewSel, setViewSel] = useState<'unit' | 'group'>(() => { try { return localStorage.getItem('wbg.view') === 'group' ? 'group' : 'unit'; } catch { return 'unit'; } });
  const reload = useCallback(async (tables?: string[]) => {
    try {
      const list = (tables && tables.length ? tables : [...TABLES, ...OPTIONAL_TABLES]) as string[];
      const opt = (t: string) => (OPTIONAL_TABLES as readonly string[]).includes(t);
      const missing: string[] = [];
      const got = await Promise.all(list.map(t => opt(t) ? fetchAll(t, ORDER[t] || 'id').catch(() => { missing.push(t); return [] as Row[]; }) : fetchAll(t, ORDER[t] || 'id')));
      // Activities of other people that I may not open still count in scores: the database sends them without names, owners or budgets.
      const ai = list.indexOf('activity_plan_lines');
      if (ai >= 0) { const extra = await fetchAllRpc('activity_lines_scoring').catch(() => [] as Row[]); const have = new Set((got[ai] as Row[]).map(a => a.id)); got[ai] = [...(got[ai] as Row[]), ...extra.filter(a => !have.has(a.id)).map(a => ({ ...a, _hidden: true }))]; }
      // What is above me, as text without results; and the work of another head in a department I lead, without saying whose it is, so its score stays whole.
      if (list.some(t => EXTRA.includes(t))) { const [up, rest] = await Promise.all(['cascade_above', 'line_rest'].map(f => sb.rpc(f).then(r => (r.data || {}) as Record<string, Row[]>, () => ({} as Record<string, Row[]>))));
        EXTRA.forEach(t => { const i = list.indexOf(t); if (i < 0) return; const have = new Set((got[i] as Row[]).map(x => x.id).filter(Boolean)); got[i] = [...(got[i] as Row[]), ...(up[t] || []).filter(x => !have.has(x.id)).map(x => ({ ...x, _above: true })), ...(rest[t] || []).filter(x => !x.id || !have.has(x.id)).map(x => ({ ...x, _hidden: true }))]; }); }
      setDb(prev => {
        const next: any = { ...(prev || {}) };
        list.forEach((t, i) => { next[t] = got[i]; });
        // people who have left (archived positions) are kept only for People & access; every other list leaves them out
        if (list.includes('positions') || list.includes('org_units')) { const on = new Map<string, string>((next.org_units || []).map((o: Row) => [o.id, o.name])); next.positions = (next.positions as Row[]).map(p => /^team member/i.test(p.title || '') && p.role && p.role !== 'employee' && p.role !== 'none' && on.get(p.org_unit_id) ? { ...p, title_raw: p.title_raw ?? p.title, title: `${roleName(p)} · ${on.get(p.org_unit_id)}` } : p); }
        if (list.includes('positions')) { next.positions_all = next.positions; next.positions = (next.positions as Row[]).filter(p => p.status !== 'Archived'); }
        [...TABLES, ...OPTIONAL_TABLES].forEach(t => { if (!next[t]) next[t] = []; });
        next.missing = [...((prev?.missing || []) as string[]).filter((t: string) => !list.includes(t)), ...missing];
        next.settings = Object.fromEntries((next.app_settings as Row[]).map(r => [r.key, r.value])); setCalendar(next.settings.calendar);
        if (!moduleOn(next, 'scorecards')) { next.scorecards = []; next.scorecard_items = []; }
        next.cache = new Map();
        return next;
      });
      setError(null);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { (async () => { await sb.rpc('claim_positions'); await reload(); })(); }, [reload]);

  const myPositions = useMemo(() => (raw?.positions || []).filter(p => p.user_id === user.id), [raw, user]);
  const realRole: Role = useMemo(() => { if (myPositions.some(p => p.group_access) && !myPositions.some(p => p.role === 'super_admin')) return 'group_strategy'; for (const r of RANK) if (myPositions.some(p => p.role === r)) return r; return 'none'; }, [myPositions]);
  const me = useMemo(() => {
    if (viewAs && raw && (realRole === 'super_admin' || realRole === 'group_strategy')) return raw.positions.find(p => p.id === viewAs) || null;
    return [...myPositions].sort((a, b) => RANK.indexOf(a.role) - RANK.indexOf(b.role))[0] || null;
  }, [viewAs, raw, myPositions, realRole]);
  // Group Strategy access can be added to someone's own role: they stay head of their department and also see and change every unit
  const role0: Role = me?.group_access && me.role !== 'super_admin' ? 'group_strategy' : (me?.role as Role) || 'none';
  const hr = useMemo(() => raw && !viewAs ? hrScope(raw, myPositions) : 'none', [raw, viewAs, myPositions]); const planning = role0 === 'super_admin' || role0 === 'group_strategy';
  const fin = useMemo(() => !!raw && !viewAs && financeScope(raw, myPositions), [raw, viewAs, myPositions]);
  const view: View = SPECIAL === 'hr' && hr !== 'none' ? 'hr' : SPECIAL === 'finance' && fin ? 'finance' : planning ? viewSel : 'own'; const setView = (v: 'unit' | 'group') => { setViewSel(v); try { localStorage.setItem('wbg.view', v); } catch { /* ignore */ } };
  // in the HR view the pages behave as they do for top management: everything to read, nothing to change
  // someone the ERP names as a manager leads their people here, also when their role in the app is still team member
  const leads = !!me && role0 === 'employee' && !!raw?.positions.some(p => p.reports_to_position_id === me.id && p.holder_name);
  const role: Role = view === 'hr' ? (hr === 'group' ? 'executive' : 'unit_head') : view === 'finance' ? 'executive' : leads ? 'div_head' : role0;
  const db = useMemo<DB | null>(() => { if (!raw || !me) return raw; const seats = viewAs ? [me] : myPositions; if (view === 'hr') return { ...raw, cache: new Map(), seen: hr === 'group' ? null : seenBy(raw, seats, true) };
    if (seesAll(seats)) return { ...raw, cache: new Map(), seen: null, focus: view === 'unit' }; return viewAs ? asSeenBy(raw, seats) : { ...raw, cache: new Map(), seen: seenBy(raw, seats) }; }, [raw, me, viewAs, myPositions, view, hr]);
  const planner = !!me?.plans_for_unit;
  const can = useCallback((cap: string) => cap === 'seeGroup' ? view === 'group' || (role === 'executive' && view !== 'unit') : view !== 'hr' && view !== 'finance' && ((CAPS[cap] || []).includes(role) || (planner && (cap === 'editPlan' || cap === 'editOKR'))), [role, planner, view]);

  const units = useMemo(() => (db?.org_units || []).filter(u => u.kind === 'unit' && u.pilot).sort((a, b) => a.sort - b.sort), [db]);
  const unit = useMemo(() => {
    if (!db) return null;
    if (can('seeGroup')) return unitSel && units.some(u => u.id === unitSel) ? unitSel : (me && units.some(u => u.id === me.unit_id) ? me.unit_id : units[0]?.id || null);
    return me?.unit_id || null;
  }, [db, can, unitSel, units, me]);
  const setUnit = (id: string) => { setUnitSel(id); try { localStorage.setItem('wbg.unit', id); } catch { /* ignore */ } };
  /** Group roles can look at all units at once on the pages that support it (Home, Overview, Reports). */
  const allUnits = can('seeGroup') && allSel;
  const setAllUnits = (v: boolean) => { setAllSel(v); try { localStorage.setItem('wbg.scope', v ? 'all' : 'unit'); } catch { /* ignore */ } };
  /** Which units "all units" means: every unit, business units only, or group functions only. */
  const setScopeKind = (k: ScopeKind) => { setKind(k); setAllUnits(true); try { localStorage.setItem('wbg.scopeKind', k); } catch { /* ignore */ } };
  const scopeUnits = useMemo(() => units.filter(u => scopeKind === 'all' || (u.unit_type === 'business' ? 'business' : 'function') === scopeKind), [units, scopeKind]);
  const scopeLabel = SCOPE_NAME[scopeKind];
  const toast = useCallback((m: string) => { setToast(m); window.setTimeout(() => setToast(null), 2600); }, []);

  const line = useMemo(() => db ? lineScope(db, me, role) : null, [db, me, role]);
  return <C.Provider value={{ view, setView, canHr: hr !== 'none', canFinance: fin, line, db, loading, error, user, reload, me, myPositions, role, can, viewAs, setViewAs, unit, setUnit, units, toast, toastMsg, allUnits, setAllUnits, scopeKind, setScopeKind, scopeUnits, scopeLabel }}>{children}</C.Provider>;
}

/** Write helper: run a Supabase call, toast errors, reload the touched tables. */
export function useSave() {
  const { reload, toast } = useData();
  return useCallback(async (fn: () => PromiseLike<{ error: any }>, tables: string[], ok?: string) => {
    const { error } = await fn();
    if (error) { toast('Not saved: ' + error.message); return false; }
    await reload(tables);
    if (ok) toast(ok);
    return true;
  }, [reload, toast]);
}

/** Framework terminology (OKR, Balanced Scorecard or KPI) — every screen uses these words. */
export const FRAMEWORKS: Record<string, { name: string; labels: Record<string, string> }> = {
  okr: { name: 'OKR — Objectives and Key Results', labels: { pillar: 'Pillar', goal: 'Strategic goal', objective: 'Objective', key_result: 'Key result', deliverable: 'Deliverable', activity: 'Activity' } },
  bsc: { name: 'Balanced Scorecard', labels: { pillar: 'Perspective', goal: 'Strategic objective', objective: 'Objective', key_result: 'Measure (KPI)', deliverable: 'Initiative milestone', activity: 'Activity' } },
  kpi: { name: 'KPI / Management by Objectives', labels: { pillar: 'Focus area', goal: 'Goal', objective: 'Objective', key_result: 'KPI', deliverable: 'Output', activity: 'Task' } },
};
export function useTerms() {
  const { db } = useData(); const f = db?.settings.framework || { type: 'okr' };
  const base = (FRAMEWORKS[f.type] || FRAMEWORKS.okr).labels; const L = { ...base, ...(f.labels || {}) };
  const t = (k: string, plural = false) => { const w = L[k] || k; return plural ? (w.endsWith('y') ? w.slice(0, -1) + 'ies' : w.endsWith('s') ? w : w + 's') : w; };
  return { t, type: f.type as string };
}
/** Which Studio pages each role opens by default (overridable in Studio → Framework & rules). */
export const STUDIO_ITEMS: Record<string, string[]> = {
  monitor: ['super_admin', 'group_strategy', 'planning_head', 'unit_head'], strategy: ['super_admin', 'group_strategy', 'planning_head'],
  okr: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'dept_head', 'div_head', 'employee'], targets: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'dept_head', 'div_head'],
  revenue: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'finance'], budget: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'finance', 'dept_head'],
  resources: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'finance'], rescope: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'finance'],
  calendar: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'finance', 'dept_head', 'div_head'], scorecards: ['super_admin', 'group_strategy', 'planning_head', 'unit_head', 'dept_head', 'div_head'],
  projects: ['super_admin', 'group_strategy'],
  behaviour: ['super_admin', 'group_strategy'],
  replan: ['super_admin', 'group_strategy', 'unit_head', 'planning_head'],
  risks: ['super_admin', 'group_strategy', 'unit_head', 'planning_head'],
};
export const STUDIO_LABELS: Record<string, string> = { monitor: 'Process monitor', strategy: 'Strategy builder', okr: 'Objective planner', targets: 'Targets & progress', revenue: 'Revenue plan', budget: 'Budget', resources: 'Resources', rescope: 'Rescope & versions', calendar: 'Planning calendar', scorecards: 'Scorecards', projects: 'Project portfolio', replan: 'ERP OKR replan', behaviour: 'Behavioural evaluation', risks: 'Risk register' };
export const WORK_PAGES: Record<string, string> = { strategy: 'Strategy', cascade: 'Cascade', okrs: 'OKRs by person', plan: 'Plan', record: 'Record', inbox: 'Inbox', evaluations: 'Evaluations', ontime: 'On-time tasks', me: 'My performance' };
/** Optional modules (Studio → Configuration → Modules). */
/** Modules listed in OFF_BY_DEFAULT stay hidden until switched on in Studio → Configuration → Modules. */
const OFF_BY_DEFAULT = ['scorecards'];
export function moduleOn(db: DB | null, k: string) { const m = db?.settings.modules || {}; return OFF_BY_DEFAULT.includes(k) ? m[k]?.enabled === true : m[k]?.enabled !== false; }
/** Who may edit the structure and its people: every unit, their own unit, or nothing (mirrors _scope_of in the database, migration 067). */
export type Scope = 'none' | 'unit' | 'group';
const isHr = (db: DB, id: string) => /(^|[^a-z])(hr|human)([^a-z]|$)/i.test(db.org_units.find(o => o.id === id)?.name || '');
export function scopeOf(db: DB, p: Row | null | undefined): Scope {
  if (!p || p.status === 'Archived') return 'none'; if (['super_admin', 'group_strategy'].includes(p.role) || p.group_access) return 'group'; if (p.structure_scope) return p.structure_scope;
  if (p.role === 'unit_head' && isHr(db, p.unit_id)) return 'group'; if (['dept_head', 'planning_head'].includes(p.role) && isHr(db, p.unit_id) && isHr(db, p.org_unit_id)) return 'group';
  if (['unit_head', 'planning_head'].includes(p.role)) return 'unit'; return ['dept_head', 'div_head'].includes(p.role) && isHr(db, p.org_unit_id) ? 'unit' : 'none';
}
/** The roles an editor may give, and so also the people they may change. */
export const rolesFor = (role: string, s: Scope): string[] => s === 'none' ? [] : ['employee', 'div_head', 'dept_head', 'finance', ...(s === 'group' ? ['planning_head', 'unit_head'] : []), ...(['super_admin', 'group_strategy'].includes(role) ? ['super_admin', 'group_strategy', 'executive'] : [])];
/** What the signed-in person sees: a rule in Configuration → Show & hide wins, otherwise the page's usual roles. */
export function useWindows() {
  const { db, role, me } = useData(); const w = db?.settings.windows || {};
  const has = (k: string, def: string[]) => ((w[k] as string[]) || def).includes(role);
  const items = { ...STUDIO_ITEMS, ...(db?.settings.studio_items || {}) } as Record<string, string[]>;
  const pmo = db?.org_units.find(o => o.id === me?.org_unit_id)?.code === 'pmo';
  const roleItem = (k: string) => (items[k] || []).includes(role) || (k === 'projects' && pmo);
  const studioAdmin = has('studio_admin', ['super_admin', 'group_strategy']);
  const on = (k: string, def = true) => featureOn(db, k, me, role, def);
  const wp = db?.settings.work_pages || {}; const work = (k: string) => on('work.' + k, !wp[k] || (wp[k] as string[]).includes(role));
  const full = has('insights', ['super_admin', 'group_strategy', 'executive', 'unit_head', 'planning_head', 'finance', 'dept_head', 'div_head']);
  const item = (k: string, fk = k) => (k === 'projects' && !moduleOn(db, 'projects') ? false : on('st.' + fk, studioAdmin || roleItem(k)));
  const ins = (k: string) => on('ins.' + k, k === 'me' ? full || moduleOn(db, 'member_insights') : full);
  const structure: Scope = db ? scopeOf(db, me) : 'none'; const team = on('st.team', studioAdmin || structure !== 'none' || ['unit_head', 'planning_head', 'dept_head', 'div_head'].includes(role)), audit = on('st.audit', studioAdmin || ['unit_head', 'planning_head'].includes(role));
  return { on, work, ins, item, team, audit, studioAdmin, structure, fullInsights: full, insights: ['me', 'overview', 'kr', 'org', 'people', 'projects', 'risks', 'reports', 'group'].some(ins),
    studio: has('studio', ['super_admin', 'group_strategy', 'planning_head', 'finance', 'unit_head', 'dept_head', 'div_head', 'employee']) };
}
/** Who may enter financial actuals: the roles set in Studio → Configuration → Access (default Finance, planners, Group) plus members of the organisations chosen there (e.g. the Finance department). */
export function canEnterActuals(db: DB | null, me: Row | null, role: string) {
  if (!db || !me) return false; const a = db.settings.actuals_entry || {};
  const roles: string[] = a.roles || ['super_admin', 'group_strategy', 'finance', 'planning_head', 'unit_head'];
  return roles.includes(role) || (a.org_unit_ids || []).includes(me.org_unit_id);
}
/** Send a notification to positions' linked users (no-op for vacant or unlinked positions). */
export async function notifyPositions(db: DB, posIds: (string | null | undefined)[], kind: string, title: string, link?: string, body?: string) {
  if ((db.settings.notify || {})[kind] === false) return;
  const users = posIds.map(id => db.positions.find(p => p.id === id)?.user_id).filter(Boolean);
  if (users.length) { const { sb } = await import('./supabase'); await sb.rpc('notify', { user_ids: users, kind, title, body: body || null, link: link || null }); }
}
/** The head position of a position's organisation (or of the level above when it heads its own). */
/** A seat with nobody in it: it carries objectives for its organisation but is skipped when work or approvals flow upward. */
export const isVacant = (p: Row | undefined | null) => !p || p.status === 'Vacant' || p.status === 'Archived' || !p.holder_name;
/** Who a position reports to: the person it was set to report to (Team & departments), otherwise the nearest filled head above it in the organisation.
 *  Vacant seats are hollow tubes: they are skipped until someone fills them, then they count again. */
export function managerOf(db: DB, pos: Row): Row | undefined {
  let o = pos.reports_to_position_id ? byId(db.positions, pos.reports_to_position_id) : undefined; let n = 0;
  while (o && isVacant(o) && n++ < 8) o = o.reports_to_position_id ? byId(db.positions, o.reports_to_position_id) : orgHead(db, o);
  if (o && !isVacant(o) && o.id !== pos.id) return o;
  return orgHead(db, pos);
}
/* In a unit the unit head comes first, whoever else is placed directly under the unit; and nobody reports to someone of a lower rank in the same place
   (two leads in one organisation would otherwise be each other's manager and approvals would go round in a circle). */
const HEAD_RANK = ['unit_head', 'executive', 'group_strategy', 'super_admin', 'dept_head', 'planning_head', 'finance', 'div_head'];
const headRank = (p: Row) => { const i = HEAD_RANK.indexOf(p.role); return i < 0 ? 99 : i; };
function orgHead(db: DB, pos: Row): Row | undefined {
  let org = db.org_units.find(u => u.id === pos.org_unit_id);
  while (org) {
    const o = org; const own = o.id === pos.org_unit_id && (pos.level !== 'employee' || pos.acting);
    const h = db.positions.filter(p => p.org_unit_id === o.id && (p.level !== 'employee' || p.acting) && p.id !== pos.id && !isVacant(p) && (!own || headRank(p) < headRank(pos))
      && !(o.kind !== 'unit' && o.kind !== 'group' && ['super_admin', 'group_strategy', 'executive'].includes(p.role))).sort((a, b) => headRank(a) - headRank(b))[0];
    if (h) return h; org = db.org_units.find(u => u.id === o.parent_id);
  }
  return undefined;
}

// convenience lookups
export type ScopeKind = 'all' | 'business' | 'function';
export const SCOPE_NAME: Record<ScopeKind, string> = { all: 'All units', business: 'Business units', function: 'Group functions' };
export const byId = (rows: Row[], id: any) => rows.find(r => r.id === id);
export function orgPath(db: DB, id: string | null | undefined): Row[] { const out: Row[] = []; let cur = byId(db.org_units, id); while (cur) { out.unshift(cur); cur = byId(db.org_units, cur.parent_id); } return out; }
export function orgChildren(db: DB, id: string) { return db.org_units.filter(u => u.parent_id === id).sort((a, b) => a.sort - b.sort); }
export function posName(db: DB, id: any) { const p = byId(db.positions, id); if (!p) return '—'; if (p.holder_name) return p.holder_name; const o = byId(db.org_units, p.org_unit_id); return p.status === 'Vacant' && o ? `${o.name} (organisation)` : p.title; }

/** Whose work and results a person may see (access.ts holds the rule). Group Strategy, system admin and top management: the unit picked. */
export function visiblePositionIds(db: DB, me: Row, _role: string, unit?: string | null): Set<string> {
  if (db.seen) return new Set([...db.seen.people, me.id]); const u = unit || me.unit_id;
  return new Set(db.positions.filter(p => p.unit_id === u).map(p => p.id).concat(me.id));
}
