import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { HappyPopup, JokeToast, SportBanner } from './lib/sport';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { sb, SPACE, setSpace, openSpecial } from './lib/supabase';
import { DataProvider, byId, ROLE_NAME, roleName, type Role, useData, useTerms, useWindows, moduleOn, canEnterActuals } from './lib/data';
import { weekStart } from './lib/calc';
import { Seg, HelpProvider } from './lib/ui';
import { Bell } from './lib/social';
import DoorScreen from './pages/Login';
import { enter, signOutBoth, watchTracker, wrongAddress, type Door } from './lib/tracker';
import { JoinScreen } from './pages/Join';
import { teamOf } from './pages/Work';
import { ActivityProgress } from './pages/work/Activities';
import { LoadMyUnit } from './pages/studio/LoadMyUnit';
import { NewObjective } from './pages/work/MyGoals';
import { toDecide } from './pages/work/Approvals';
import { InboxPage, Today } from './pages/work/Inbox';
import { PlanPage } from './pages/work/Plan';
import { RecordPage } from './pages/work/Record';
import { MyInsights, StrategicPlan } from './pages/work/Strategy';
import { CascadePage } from './pages/work/Cascade';
import { Search } from './lib/search';

/* Heavier pages load when they are opened, so the first screen comes up faster. */
const GoalsQuarter = lazy(() => import('./pages/Goals').then(m => ({ default: m.GoalsQuarter })));
const GroupView = lazy(() => import('./pages/Goals').then(m => ({ default: m.GroupView })));
const StrategyOverview = lazy(() => import('./pages/Goals').then(m => ({ default: m.StrategyOverview })));
const KrFollowUp = lazy(() => import('./pages/Goals').then(m => ({ default: m.KrFollowUp })));
const RevenuePlan = lazy(() => import('./pages/AnnualPlan').then(m => ({ default: m.RevenuePlan })));
const BudgetPlan = lazy(() => import('./pages/AnnualPlan').then(m => ({ default: m.BudgetPlan })));
const PlanCalendar = lazy(() => import('./pages/Resources').then(m => ({ default: m.PlanCalendar })));
const Resources = lazy(() => import('./pages/Resources').then(m => ({ default: m.Resources })));
const Rescope = lazy(() => import('./pages/Resources').then(m => ({ default: m.Rescope })));
const PerfOrg = lazy(() => import('./pages/Performance').then(m => ({ default: m.PerfOrg })));
const PerfPeople = lazy(() => import('./pages/Performance').then(m => ({ default: m.PerfPeople })));
const RescopeEditor = lazy(() => import('./pages/studio/More').then(m => ({ default: m.RescopeEditor })));
const ResourcesMonthly = lazy(() => import('./pages/studio/More').then(m => ({ default: m.ResourcesMonthly })));
const RiskRegister = lazy(() => import('./pages/studio/Risks').then(m => ({ default: m.RiskRegister })));
const Portfolio = lazy(() => import('./pages/studio/More').then(m => ({ default: m.Portfolio })));
const Backup = lazy(() => import('./pages/studio/More').then(m => ({ default: m.Backup })));
const ErpReplan = lazy(() => import('./pages/studio/More').then(m => ({ default: m.ErpReplan })));
const Overview = lazy(() => import('./pages/insights/Insights').then(m => ({ default: m.Overview })));
const FinancePage = lazy(() => import('./pages/insights/Insights').then(m => ({ default: m.FinancePage })));
const WhoDoesWhat = lazy(() => import('./pages/insights/Insights').then(m => ({ default: m.WhoDoesWhat })));
const Monitor = lazy(() => import('./pages/studio/Studio').then(m => ({ default: m.Monitor })));
const StrategyBuilder = lazy(() => import('./pages/studio/Studio').then(m => ({ default: m.StrategyBuilder })));
const Scorecards = lazy(() => import('./pages/studio/Studio').then(m => ({ default: m.Scorecards })));
const Framework = lazy(() => import('./pages/studio/Studio').then(m => ({ default: m.Framework })));
const Team = lazy(() => import('./pages/Team'));
const Audit = lazy(() => import('./pages/studio/Studio').then(m => ({ default: m.Audit })));
const BehaviourStudio = lazy(() => import('./pages/studio/Behaviour').then(m => ({ default: m.BehaviourStudio })));
const EvaluationsPage = lazy(() => import('./pages/work/Evaluations').then(m => ({ default: m.EvaluationsPage })));
const OnTimePage = lazy(() => import('./pages/work/OnTime').then(m => ({ default: m.OnTimePage })));
const ActivityPlan = lazy(() => import('./pages/studio/ActivityPlan').then(m => ({ default: m.ActivityPlan })));
const TrackerLinks = lazy(() => import('./pages/studio/TrackerLinks').then(m => ({ default: m.TrackerLinks })));
const PillarMatrix = lazy(() => import('./pages/PillarMatrix').then(m => ({ default: m.PillarMatrix })));
const MyPerformance = lazy(() => import('./pages/work/MyPerformance').then(m => ({ default: m.MyPerformance })));
const Profile = lazy(() => import('./pages/Profile'));
const SettingsPeople = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsPeople })));
const SettingsImport = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsImport })));
const MyOkrs = lazy(() => import('./pages/work/MyOkrs'));
const OkrPlan = lazy(() => import('./pages/OkrPlan'));
const Reports = lazy(() => import('./pages/Reports'));

type Win = 'work' | 'insights' | 'studio';
type Item = { to: string; label: string; icon: string; badge?: number };
const I: Record<string, string> = {
  today: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', week: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4', goals: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zm0 4a5 5 0 1 0 0 10a5 5 0 1 0 0-10zm0 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
  deliv: 'M5 12l4 4L19 6', inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z', me: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  overview: 'M4 20V10M10 20V4M16 20v-7M22 20H2', strategy: 'M12 2l3 6 6 .9-4.5 4.3 1 6.3L12 16.6 6.5 19.5l1-6.3L3 8.9 9 8z', align: 'M6 4v16M6 8h8M6 14h12M14 8v0M18 14v0',
  people: 'M8 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM2 20c0-3 3-5 6-5s6 2 6 5M12 20c0-3 2-5 4-5s6 2 6 5', perf: 'M3 3v18h18M7 14l4-4 4 4 5-6',
  reports: 'M5 3h10l4 4v14H5zM8 12h8M8 16h8M8 8h4', monitor: 'M3 4h18v12H3zM8 20h8M12 16v4', plan: 'M4 4h16v4H4zM4 10h10v4H4zM4 16h13v4H4z',
  money: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', res: 'M3 12h18M3 6h18M3 18h12', card: 'M4 5h16v14H4zM8 9h8M8 13h5', cog: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM3 12h2M19 12h2M12 3v2M12 19v2', audit: 'M9 5h10M9 12h10M9 19h10M4 5h1M4 12h1M4 19h1',
};
const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The HR view: results of everyone, to read. It has its own pages so it never mixes with HR's work in its own department. */
const HR_PAGES: [string, string, string][] = [['/insights/people', 'People results', 'people'], ['/insights/performance', 'Departments', 'perf'], ['/okrs', 'OKRs by person', 'goals'], ['/insights/reports', 'Reports', 'reports'], ['/studio/team', 'Structure & people', 'people']];
/** The finance view: the money of every unit, to read. */
const FIN_PAGES: [string, string, string][] = [['/insights/finance', 'Financial performance', 'money'], ['/insights/reports', 'Statements', 'reports']];
function useNavItems(win: Win): { label?: string; fold?: boolean; items: Item[] }[] {
  const { db, me, role, can, view } = useData(); const { t } = useTerms(); const W = useWindows();
  return useMemo(() => {
    if (!db || !me) return [];
    if (view === 'hr' || view === 'finance') return [{ label: view === 'hr' ? 'HR view' : 'Finance view', items: (view === 'hr' ? HR_PAGES.filter(x => x[0] !== '/studio/team' || W.structure === 'group') : FIN_PAGES).map(([to, label, icon]) => ({ to, label, icon: I[icon] })) }];
    if (win === 'work') {
      const lead = role !== 'employee'; const team = lead ? teamOf(db, me, ['unit_head', 'planning_head', 'super_admin', 'group_strategy', 'executive'].includes(role)).filter(x => x.id !== me.id) : []; const ids = new Set(team.map(x => x.id));
      const inbox = toDecide(db, me, role).mine.length + db.objectives.filter(o => o.status === 'Submitted' && ids.has(o.owner_position_id)).length + db.deliverables.filter(d => d.status === 'done' && ids.has(d.owner_position_id)).length + db.week_reviews.filter(r => ids.has(r.position_id) && r.submitted_at && !r.feedback_at).length + db.scorecards.filter(s => ids.has(s.position_id) && s.status === 'Discuss').length;
      const unread = db.messages.filter(m => m.to_user === me.user_id && !m.read_at).length;
      const items: Item[] = [{ to: '/today', label: 'Today', icon: I.today }, ...[{ k: 'activities', to: '/activities', label: 'Activities', icon: I.plan }, { k: 'okrs', to: '/okrs', label: role === 'employee' ? 'My OKRs' : 'OKRs by person', icon: I.goals },
        { k: 'strategy', to: '/strategy', label: 'Strategy', icon: I.strategy }, { k: 'cascade', to: '/cascade', label: 'Cascade', icon: I.align }, { k: 'me', to: '/me', label: 'My performance', icon: I.me }, { k: 'inbox', to: '/inbox', label: 'Inbox', icon: I.inbox, badge: (lead ? inbox : toDecide(db, me, role).mine.length) + unread },
        { k: 'evaluations', to: '/evaluations', label: 'Evaluations', icon: I.people }, { k: 'ontime', to: '/ontime', label: 'On-time tasks', icon: I.deliv }, { k: 'record', to: '/record', label: 'Financial actuals', icon: I.money }].filter(x => W.work(x.k)).filter(x => x.k !== 'record' || canEnterActuals(db, me, role))];
      return [{ items }];
    }
    const n = (xs: (Item & { k: string; when?: boolean })[]) => xs.filter(x => W.ins(x.k) && x.when !== false);
    if (win === 'insights') return [{ items: n([{ k: 'me', to: '/insights/me', label: 'My insights', icon: I.me }, { k: 'overview', to: '/insights/overview', label: 'Overview', icon: I.overview }, { k: 'kr', to: '/insights/kr-followup', label: 'Key result follow-up', icon: I.deliv }]) },
      { label: 'Performance', items: n([{ k: 'org', to: '/insights/performance', label: 'Organisation', icon: I.perf }, { k: 'people', to: '/insights/people', label: 'People', icon: I.people }, { k: 'projects', to: '/insights/projects', label: 'Projects', icon: I.plan, when: moduleOn(db, 'projects') }, { k: 'risks', to: '/insights/risks', label: 'Risks', icon: I.goals }]) },
      { label: 'Reports', items: n([{ k: 'reports', to: '/insights/reports', label: 'Reports', icon: I.reports }, { k: 'group', to: '/insights/group', label: 'Unit contribution', icon: I.strategy, when: can('seeGroup') }]) }].filter(g => g.items.length);
    const f = (xs: (Item & { k: string; fk?: string })[]) => xs.filter(x => W.item(x.k, x.fk) && !(role === 'employee' && ['/studio/load-unit', '/studio/tracker-links'].includes(x.to)));
    const g: { label?: string; fold?: boolean; items: Item[] }[] = [{ items: f([{ k: 'monitor', to: '/studio/monitor', label: 'Process monitor', icon: I.monitor }]) },
      { label: 'Start here', items: f([{ k: 'okr', fk: 'load', to: '/studio/load-unit', label: 'Load my unit', icon: I.res }, { k: 'okr', to: '/studio/okr', label: `${t('objective')} planner`, icon: I.goals }, { k: 'okr', fk: 'activities', to: '/studio/activities', label: 'Activity plan', icon: I.plan }, { k: 'okr', fk: 'tracker', to: '/studio/tracker-links', label: 'Tracker links', icon: I.plan }]) },
      { label: 'More planning', fold: true, items: f([{ k: 'strategy', to: '/studio/strategy', label: 'Strategy builder', icon: I.strategy }, { k: 'strategy', fk: 'pillars', to: '/studio/pillars', label: 'Pillar contribution', icon: I.strategy }, { k: 'targets', to: '/studio/targets', label: 'Targets & progress', icon: I.plan }, { k: 'revenue', to: '/studio/revenue', label: 'Revenue plan', icon: I.money }, { k: 'budget', to: '/studio/budget', label: 'Budget', icon: I.money }, { k: 'resources', to: '/studio/resources', label: 'Resources & payments', icon: I.res }, { k: 'rescope', to: '/studio/rescope', label: 'Rescope & change requests', icon: I.plan }, { k: 'calendar', to: '/studio/calendar', label: 'Planning calendar', icon: I.week }]) },
      { label: 'Performance', items: f([...(moduleOn(db, 'scorecards') ? [{ k: 'scorecards', to: '/studio/scorecards', label: 'Scorecards', icon: I.card }] : []), { k: 'behaviour', to: '/studio/behaviour', label: 'Behavioural evaluation', icon: I.people }, { k: 'projects', to: '/studio/projects', label: 'Project portfolio', icon: I.plan }, { k: 'risks', to: '/studio/risks', label: 'Risk register', icon: I.goals }, ...(moduleOn(db, 'erp_replan') ? [{ k: 'replan', to: '/studio/replan', label: 'ERP OKR replan', icon: I.goals }] : [])]) }];
    if (W.studioAdmin && view === 'group') g.push({ label: 'System', items: [{ to: '/studio/team', label: 'Structure & people', icon: I.people }, { to: '/studio/framework', label: 'Configuration', icon: I.cog }, { to: '/studio/people', label: 'People & access', icon: I.people }, { to: '/studio/import', label: 'Data import', icon: I.res }, { to: '/studio/backup', label: 'Backup & restore', icon: I.res }, { to: '/studio/audit', label: 'Changes & undo', icon: I.audit }] });
    else { const it = [...(W.team ? [{ to: '/studio/team', label: 'Structure & people', icon: I.people }] : []), ...(W.audit ? [{ to: '/studio/audit', label: 'Changes & undo', icon: I.audit }] : [])]; if (it.length) g.push({ label: 'System', items: it }); }
    return g.filter(x => x.items.length);
  }, [db, me, role, can, t, win, W, view]);
}

/** System admin only: preview the app as the head or a team member of any department or division. */
function SeeAs() {
  const { db, viewAs, setViewAs, setUnit } = useData(); const nav = useNavigate(); if (!db) return null;
  const units = db.org_units.filter(u => u.kind === 'unit' && u.pilot).sort((a, b) => a.sort - b.sort);
  const pick = (orgId: string, head: boolean) => { const ps = db.positions.filter(p => p.org_unit_id === orgId); return head ? ps.find(p => p.level !== 'employee') : ps.find(p => p.level === 'employee' && p.holder_name); };
  const groupRoles = db.positions.filter(p => ['group_strategy', 'executive'].includes(p.role));
  const opts: { label: string; options: [string, string][] }[] = [{ label: 'Group', options: groupRoles.map(p => [p.id, p.title] as [string, string]) }];
  units.forEach(u => { const orgs = db.org_units.filter(o => o.unit_id === u.id).sort((a, b) => (a.kind === 'unit' ? -1 : b.kind === 'unit' ? 1 : a.sort - b.sort));
    const o2: [string, string][] = []; orgs.forEach(o => { const h = pick(o.id, true), t = pick(o.id, false); const nm = o.kind === 'unit' ? 'Unit' : o.name; if (h) o2.push([h.id, `${nm} — head${h.status === 'Vacant' ? ' (vacant)' : ''}`]); if (t) o2.push([t.id, `${nm} — team member`]); });
    opts.push({ label: u.name, options: o2 }); });
  return <label className="f" style={{ padding: '0 10px 8px' }}>See it as
    <select value={viewAs || ''} onChange={e => { const id = e.target.value || null; setViewAs(id); const p = id && db.positions.find(x => x.id === id); if (p && p.unit_id) setUnit(p.unit_id); nav('/today'); }}>
      <option value="">Myself</option>{opts.map(g => <optgroup key={g.label} label={g.label}>{g.options.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</optgroup>)}
    </select></label>;
}

/** Older links pointed to views of the former combined page. */
function StrategyRoute() { const q = new URLSearchParams(useLocation().search); return q.get('view') === 'units' ? <Navigate to="/cascade?view=strategy&scope=all" replace /> : q.get('o') ? <Navigate to="/cascade" replace /> : <StrategicPlan />; }

/** Two or more views of one Studio page, switched at the top (keeps earlier views available instead of dropping them). */
function Views({ views }: { views: [string, string, ReactNode][] }) {
  const [v, setV] = useState(views[0][0]);
  return <><div className="viewsw"><Seg value={v} options={views.map(([k, l]) => [k, l] as [string, string])} onChange={setV} /></div>{views.find(x => x[0] === v)?.[2]}</>;
}

function Shell() {
  const { db, loading, error, me, role, viewAs, setViewAs, toastMsg, myPositions, user, view, setView, canHr, canFinance } = useData();
  const loc = useLocation(); const nav = useNavigate(); const W = useWindows(); const { t } = useTerms();
  const [side, setSide] = useState(false);
  const win: Win = loc.pathname.startsWith('/insights') ? 'insights' : loc.pathname.startsWith('/studio') ? 'studio' : 'work';
  const groups = useNavItems(win);
  useEffect(() => { setSide(false); window.scrollTo(0, 0); }, [loc.pathname]);
  if (loading) return <div className="login"><p className="note">Loading…</p></div>;
  if (error) return <div className="login"><div className="card"><h2>Could not load</h2><p className="note">{error}</p><button className="btn" onClick={() => location.reload()}>Try again</button></div></div>;
  if (!me) return <JoinScreen />;
  const special = view === 'hr' ? HR_PAGES : view === 'finance' ? FIN_PAGES : null;
  if (special && !special.some(x => loc.pathname === x[0]) && !(view === 'hr' && loc.pathname === '/insights/people-work')) return <Navigate to={special[0][0]} replace />;
  // the views this person can switch between; without a switch, everyone works in their own unit
  const planning = view === 'unit' || view === 'group'; const own = planning ? 'My unit' : 'My work';
  const views: [string, string, string, () => void][] = viewAs ? [] : [[planning ? 'unit' : 'own', own, 'Your own unit, team and work', () => planning ? setView('unit') : openSpecial(null)],
    ...(planning ? [['group', 'Planning view', 'Every unit', () => setView('group')] as [string, string, string, () => void]] : []), ...(canHr ? [['hr', 'HR view', 'Everyone’s results, to read', () => openSpecial('hr')] as [string, string, string, () => void]] : []), ...(canFinance ? [['finance', 'Finance view', 'Financial figures of every unit, to read', () => openSpecial('finance')] as [string, string, string, () => void]] : [])];
  const isAdmin = myPositions.some(p => p.role === 'super_admin');
  const wins: [Win, string][] = special ? [] : [['work', 'Work'], ...(W.insights ? [['insights', 'Insights'] as [Win, string]] : []), ...(W.studio ? [['studio', 'Studio'] as [Win, string]] : [])];
  const firstStudio = ['monitor', 'okr', 'targets', 'revenue', 'budget', 'strategy', 'resources', 'rescope', 'calendar', 'scorecards', 'projects'].find(k => W.item(k)) || 'monitor';
  const firstIns = (([['overview', 'overview'], ['me', 'me'], ['org', 'performance'], ['people', 'people'], ['kr', 'kr-followup'], ['reports', 'reports'], ['risks', 'risks'], ['group', 'group']] as [string, string][]).find(([k]) => W.ins(k)) || ['me', 'me'])[1].replace(/^/, '/insights/');
  const go = (w: Win) => nav(w === 'work' ? '/today' : w === 'insights' ? firstIns : '/studio/' + firstStudio);
  const S = (k: string, el: ReactNode, fk?: string) => ok(W.studio && W.item(k, fk), el);
  const N = (k: string, el: ReactNode) => ok(!!special || W.ins(k), el);
  const ok = (cond: boolean, el: ReactNode) => cond ? el : <Navigate to="/today" replace />;
  return <div className={'shell win-' + win}>
    <aside className={'side' + (side ? ' open' : '')}>
      <div className="brand"><span>WBG</span>Planning<span className="sp" /><a href="/" title="Back to the weekly tracker" style={{ fontSize: 12, marginRight: 8, color: 'inherit', textDecoration: 'underline' }}>Weekly tracker ↩</a><Bell /></div>
      {W.on('fn.search') && <div style={{ padding: '0 10px 8px' }}><Search /></div>}
      {wins.length > 1 && <div className="winsw" role="tablist" aria-label="Window">{wins.map(([k, l]) => <button key={k} role="tab" aria-selected={win === k} className={win === k ? 'on' : ''} onClick={() => go(k)}>{l}</button>)}</div>}
      <nav aria-label="Main">{groups.map((g, gi) => <div key={gi} className="navg">{g.fold ? <details open={g.items.some(it => loc.pathname.startsWith(it.to))} key={loc.pathname.startsWith('/studio') ? g.items.some(it => loc.pathname.startsWith(it.to)) + '' : 'x'}><summary className="navl" style={{ cursor: 'pointer' }}>{g.label}</summary>{g.items.map(it => <NavLink key={it.to} to={it.to} className={({ isActive }) => 'mod' + (isActive || (it.to === '/strategy' && loc.pathname.startsWith('/goals')) || (it.to === '/insights/people' && loc.pathname === '/insights/people-work') ? ' on' : '')}><Ico d={it.icon} /><span>{it.label}</span>{it.badge ? <i className="cnt">{it.badge}</i> : null}</NavLink>)}</details> : <>{g.label && <div className="navl">{g.label}</div>}{g.items.map(it => <NavLink key={it.to} to={it.to} className={({ isActive }) => 'mod' + (isActive || (it.to === '/strategy' && loc.pathname.startsWith('/goals')) || (it.to === '/insights/people' && loc.pathname === '/insights/people-work') ? ' on' : '')}><Ico d={it.icon} /><span>{it.label}</span>{it.badge ? <i className="cnt">{it.badge}</i> : null}</NavLink>)}</>}</div>)}</nav>
      <div className="sbot">
        <NavLink to="/profile" className="who" title="My profile and password" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}><b>{me.holder_name || me.title}</b>{me.title} · {me.group_access || me.acting ? roleName(me) + (me.group_access ? ' + Group' : '') : ROLE_NAME[me.role as Role]} · <u>My profile</u></NavLink>
        {isAdmin && (viewAs || view === 'group') && <SeeAs />}
        {(SPACE === 'demo' || W.on('fn.demo')) && <button className="mod" onClick={() => setSpace(SPACE === 'demo' ? 'live' : 'demo')} title={SPACE === 'demo' ? 'Go back to the real planning space' : 'Open the practice space — nothing you enter there is real'}><Ico d="M5 4h14v12H5zM9 20h6M12 16v4" /><span>{SPACE === 'demo' ? 'Back to Live' : 'Open Demo'}</span></button>}
        <button className="mod" onClick={signOutBoth}><Ico d="M15 12H4m0 0l4-4m-4 4l4 4M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" /><span>Sign out</span></button>
      </div>
    </aside>
    <div className="mainw">
      <div className="topm"><button className="burger" onClick={() => setSide(true)} aria-label="Menu">☰</button><b>WBG Planning</b><span className="sp" /><Bell /></div>
      {views.length > 1 && <div className="viewbar"><div className="seg" role="group" aria-label="View">{views.map(([k, l, tip, go]) => <button key={k} className={view === k ? 'on' : ''} aria-pressed={view === k} title={tip} onClick={() => { if (view !== k) go(); }}>{l}</button>)}</div><span className="note">{view === 'group' ? 'Every unit' : view === 'hr' ? 'Everyone’s results, to read' : view === 'finance' ? 'Financial figures of every unit, to read' : byId(db!.org_units, me.unit_id)?.name}</span></div>}
      {SPACE === 'demo' && <div className="banner warn" style={{ margin: '12px 28px 0' }}><b>Demo</b> — a practice copy to explain how the system works. Anything you enter here is not real and is kept apart from Live. <button className="btn sm" onClick={() => setSpace('live')}>Go to Live</button></div>}
      {W.on('today.sport') && <SportBanner />}
      {!viewAs && W.on('today.happy') && <HappyPopup />}
      {!viewAs && W.on('today.happy') && <JokeToast />}
      {viewAs && <div className="banner" style={{ margin: '12px 28px 0' }}>Previewing as <b>{me.holder_name || me.title}</b> ({roleName(me)}). You see exactly what they see. <button className="btn sm" onClick={() => setViewAs(null)}>Back to myself</button></div>}
      <Suspense fallback={<p className="note" style={{ padding: 28 }}>Loading…</p>}><Routes>
        <Route path="/" element={<Navigate to="/today" replace />} />
        {/* Work window */}
        <Route path="/today" element={<Today />} />
        <Route path="/okrs" element={ok(view === 'hr' || W.work('okrs'), <MyOkrs />)} />
        <Route path="/activities" element={ok(W.work('activities'), <ActivityProgress />)} />
        <Route path="/strategy" element={ok(W.work('strategy'), <StrategyRoute />)} />
        <Route path="/cascade" element={ok(W.work('cascade'), <CascadePage />)} />
        <Route path="/my-insights" element={<Navigate to="/insights/me" replace />} />
        <Route path="/insights/me" element={N('me', <MyInsights />)} />
        <Route path="/insights/plan" element={<Navigate to="/strategy" replace />} />
        <Route path="/plan" element={ok(W.work('plan'), <PlanPage />)} />
        <Route path="/record" element={ok(W.work('record'), <RecordPage />)} />
        <Route path="/week" element={<Navigate to="/record" replace />} />
        <Route path="/goals" element={<Navigate to="/cascade" replace />} />
        <Route path="/goals/new" element={<NewObjective />} />
        <Route path="/deliverables" element={<Navigate to="/plan?tab=deliverables" replace />} />
        <Route path="/inbox" element={ok(W.work('inbox'), <InboxPage />)} />
        <Route path="/evaluations" element={ok(W.work('evaluations'), <EvaluationsPage />)} />
        <Route path="/ontime" element={ok(W.work('ontime'), <OnTimePage />)} />
        <Route path="/me" element={ok(W.work('me'), <MyPerformance />)} />
        <Route path="/profile" element={<Profile />} />
        {/* Insights window */}
        <Route path="/insights" element={<Navigate to={firstIns} replace />} />
        <Route path="/insights/overview" element={N('overview', <Overview />)} />
        <Route path="/insights/strategy" element={<Navigate to="/strategy" replace />} />
        <Route path="/insights/map" element={<Navigate to="/cascade" replace />} />
        <Route path="/insights/all-cascade" element={<Navigate to="/cascade?view=strategy&scope=all" replace />} />
        <Route path="/insights/alignment" element={<Navigate to="/cascade" replace />} />
        <Route path="/insights/kr-followup" element={N('kr', <KrFollowUp />)} />
        <Route path="/insights/people-work" element={N('people', <WhoDoesWhat />)} />
        <Route path="/insights/performance" element={N('org', <PerfOrg />)} />
        <Route path="/insights/people" element={N('people', <PerfPeople />)} />
        <Route path="/insights/reports" element={N('reports', <Reports />)} />
        <Route path="/insights/finance" element={ok(view === 'finance', <FinancePage />)} />
        <Route path="/insights/group" element={N('group', <GroupView />)} />
        <Route path="/insights/pillars" element={<Navigate to="/insights/reports?tab=pillars" replace />} />
        <Route path="/studio/pillars" element={S('strategy', <PillarMatrix />, 'pillars')} />
        <Route path="/insights/projects" element={N('projects', <Portfolio />)} />
        <Route path="/insights/risks" element={N('risks', <RiskRegister />)} />
        {/* Studio window */}
        <Route path="/studio" element={<Navigate to={'/studio/' + firstStudio} replace />} />
        <Route path="/studio/monitor" element={S('monitor', <Monitor />)} />
        <Route path="/studio/strategy" element={S('strategy', <StrategyBuilder />)} />
        <Route path="/studio/okr" element={S('okr', <OkrPlan />)} />
        <Route path="/studio/activities" element={S('okr', <ActivityPlan />, 'activities')} />
        <Route path="/studio/load-unit" element={S('okr', role === 'employee' ? <Navigate to="/studio/okr" replace /> : <LoadMyUnit />, 'load')} />
        <Route path="/studio/tracker-links" element={S('okr', role === 'employee' ? <Navigate to="/studio/okr" replace /> : <TrackerLinks />, 'tracker')} />
        <Route path="/studio/targets" element={S('targets', <GoalsQuarter />)} />
        <Route path="/studio/revenue" element={S('revenue', <RevenuePlan />)} />
        <Route path="/studio/budget" element={S('budget', <BudgetPlan />)} />
        <Route path="/studio/resources" element={S('resources', <Views views={[['month', 'Monthly priorities & payments', <ResourcesMonthly />], ['quarter', 'Quarter waterline', <Resources />]]} />)} />
        <Route path="/studio/rescope" element={S('rescope', <Views views={[['grid', 'Quarter grid (approved vs new)', <RescopeEditor />], ['whole', 'Whole-plan rescope / replan', <Rescope />]]} />)} />
        <Route path="/studio/replan" element={ok(W.studio && W.item('replan'), <ErpReplan />)} />
        <Route path="/studio/projects" element={ok(W.item('projects'), <Portfolio edit />)} />
        <Route path="/studio/risks" element={ok(W.item('risks'), <RiskRegister edit />)} />
        <Route path="/studio/calendar" element={S('calendar', <PlanCalendar />)} />
        <Route path="/studio/scorecards" element={S('scorecards', moduleOn(db, 'scorecards') ? <Scorecards /> : <Navigate to="/studio" replace />)} />
        <Route path="/studio/behaviour" element={S('behaviour', <BehaviourStudio />)} />
        <Route path="/studio/framework" element={ok(W.studioAdmin, <Framework />)} />
        <Route path="/studio/people" element={ok(W.studioAdmin, <SettingsPeople />)} />
        <Route path="/studio/import" element={ok(W.studioAdmin, <SettingsImport />)} />
        <Route path="/studio/team" element={ok(W.team && (view !== 'hr' || W.structure === 'group'), <Team />)} />
        <Route path="/studio/audit" element={ok(W.audit, <Audit />)} />
        <Route path="/studio/backup" element={ok(W.studioAdmin, <Backup />)} />
        {/* old addresses */}
        <Route path="/home" element={<Navigate to="/today" replace />} />
        <Route path="/work" element={<Navigate to="/record" replace />} />
        <Route path="/strategy/*" element={<Navigate to="/strategy" replace />} />
        <Route path="/plan/okr" element={<Navigate to="/studio/okr" replace />} />
        <Route path="/plan/revenue" element={<Navigate to="/studio/revenue" replace />} />
        <Route path="/plan/rescope" element={<Navigate to="/studio/rescope" replace />} />
        <Route path="/plan/*" element={<Navigate to="/plan" replace />} />
        <Route path="/performance/*" element={<Navigate to="/me" replace />} />
        <Route path="/reports" element={<Navigate to="/insights/reports" replace />} />
        <Route path="/settings/people" element={<Navigate to="/studio/people" replace />} />
        <Route path="/settings/*" element={<Navigate to="/studio/framework" replace />} />
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Routes></Suspense>
    </div>
    {toastMsg && <div className="toast" role="status">{toastMsg}</div>}

  </div>;
}

export default function App() {
  const [door, setDoor] = useState<Door | null>(null); const [session, setSession] = useState<any>(null);
  useEffect(() => {
    if (wrongAddress()) return;
    let on = true; const go = async () => { const d = await enter(); const { data } = await sb.auth.getSession(); if (on) { setSession(data.session); setDoor(d === 'open' && !data.session ? 'offline' : d); } }; go();
    const { data } = sb.auth.onAuthStateChange((e, s) => { if (e === 'TOKEN_REFRESHED' || e === 'USER_UPDATED') setSession(s); });
    const off = watchTracker(() => { sb.auth.signOut({ scope: 'local' }).then(() => { setSession(null); setDoor('signin'); }); });
    return () => { on = false; data.subscription.unsubscribe(); off(); };
  }, []);
  if (!door) return null;
  if (door !== 'open' || !session) return <DoorScreen door={door === 'open' ? 'offline' : door} />;
  return <DataProvider key={session.user.id} user={session.user}><HelpProvider><Shell /></HelpProvider></DataProvider>;
}
