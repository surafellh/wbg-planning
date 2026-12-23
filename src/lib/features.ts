/* Every page and function that can be shown or hidden, for everyone or for chosen roles, units or people (Studio → Configuration → Show & hide).
   A rule decides what people SEE. What they may read and save is still decided by the database. */
import type { DB, Row } from './data';

export type FeatureRule = { mode: 'all' | 'none' | 'only' | 'except'; roles?: string[]; units?: string[]; people?: string[] };
export type Feature = { k: string; label: string; what: string; /** hidden until a rule switches it on */ off?: boolean };
export const FEATURES: { group: string; items: Feature[] }[] = [
  { group: 'Work', items: [
    { k: 'work.activities', label: 'Activities', what: 'The activity plan and monthly results' }, { k: 'work.okrs', label: 'My OKRs / OKRs by person', what: 'Objectives and key results person by person' },
    { k: 'work.strategy', label: 'Strategy & cascade', what: 'How the work connects to the strategy' }, { k: 'work.me', label: 'My performance', what: 'A person’s own result and how it is made' },
    { k: 'work.inbox', label: 'Inbox', what: 'Decisions, notifications and messages' }, { k: 'work.evaluations', label: 'Evaluations', what: '360-degree behavioural ratings to fill in' },
    { k: 'work.ontime', label: 'On-time tasks', what: 'Recurring tasks with a deadline' }, { k: 'work.record', label: 'Financial actuals', what: 'Entry of revenue and cost actuals (for people allowed to enter them)' }] },
  { group: 'Functions', items: [
    { k: 'fn.add_activity', label: 'Add an activity', what: 'The + Activity button for one’s own plan' }, { k: 'fn.evidence', label: 'Evidence files', what: 'One file per activity and month' }, { k: 'fn.notes', label: 'What was done', what: 'The monthly description on an activity' },
    { k: 'fn.weekly', label: 'Weekly tasks under an activity', what: 'Tasks from the weekly tracker shown as evidence' }, { k: 'fn.org_part', label: 'Organisation part in results', what: 'Shows the organisation’s share in a person’s result. To leave it out of the calculation use the Scoring tab' },
    { k: 'fn.search', label: 'Search', what: 'The search box in the menu' }, { k: 'fn.demo', label: 'Demo space', what: 'The Open Demo button' }] },
  { group: 'Today page', items: [
    { k: 'today.learn', label: 'Learn with us', what: 'Daily questions' }, { k: 'today.happy', label: 'Happiness and jokes', what: 'Mood card, pop-up and jokes' }, { k: 'today.sport', label: 'Sport time', what: 'Sport reminders' }] },
  { group: 'Insights', items: [
    { k: 'ins.me', label: 'My insights', what: 'The organisation, the team and the person at a glance' }, { k: 'ins.overview', label: 'Overview', what: 'Operational and financial overview' }, { k: 'ins.kr', label: 'Key result follow-up', what: 'Key results that need attention' },
    { k: 'ins.org', label: 'Organisation performance', what: 'Scores of units, departments and divisions' }, { k: 'ins.people', label: 'People performance', what: 'Results and workload per person' }, { k: 'ins.projects', label: 'Projects', what: 'Project portfolio (read)' }, { k: 'ins.risks', label: 'Risks', what: 'Risk register (read)' },
    { k: 'ins.reports', label: 'Reports', what: 'Reports and exports' }, { k: 'ins.group', label: 'Group view', what: 'All units side by side' }, { k: 'ins.map', label: 'Strategy map and Cascade & owners (older views)', what: 'Replaced by Strategy & cascade; switch on to bring them back', off: true }] },
  { group: 'Studio', items: [
    { k: 'st.monitor', label: 'Process monitor', what: 'Where each unit is in the cycle' }, { k: 'st.load', label: 'Load my unit', what: 'Copy a unit’s plan from Demo' }, { k: 'st.okr', label: 'Objective planner', what: 'Objectives, key results and weights' }, { k: 'st.activities', label: 'Activity plan', what: 'The unit’s whole activity plan' }, { k: 'st.tracker', label: 'Tracker links', what: 'Weekly tasks matched to activities' },
    { k: 'st.strategy', label: 'Strategy builder', what: 'Pillars and goals' }, { k: 'st.pillars', label: 'Pillar contribution', what: 'How much each unit serves each pillar' }, { k: 'st.targets', label: 'Targets & progress', what: 'Quarter and month targets' }, { k: 'st.revenue', label: 'Revenue plan', what: '' }, { k: 'st.budget', label: 'Budget', what: '' }, { k: 'st.resources', label: 'Resources & payments', what: '' },
    { k: 'st.rescope', label: 'Rescope & change requests', what: '' }, { k: 'st.calendar', label: 'Planning calendar', what: '' }, { k: 'st.behaviour', label: 'Behavioural evaluation', what: 'Rounds, raters and results' }, { k: 'st.projects', label: 'Project portfolio', what: '' }, { k: 'st.risks', label: 'Risk register', what: '' }, { k: 'st.team', label: 'Team & departments', what: 'People, moves and departments of one’s own unit' }, { k: 'st.audit', label: 'Changes & undo', what: '' }] },
];
const OFF = new Set(FEATURES.flatMap(g => g.items).filter(f => f.off).map(f => f.k));
export const ruleOf = (db: DB | null, k: string): FeatureRule | undefined => (db?.settings.feature_access || {})[k];
const listed = (r: FeatureRule, me: Row | null, role: string) => (r.roles || []).includes(role) || (!!me && ((r.units || []).includes(me.unit_id) || (r.units || []).includes(me.org_unit_id) || (r.people || []).includes(me.id)));
/** Whether a feature is shown. `def` is what applies without a rule (the page's usual roles). */
export function featureOn(db: DB | null, k: string, me: Row | null, role: string, def = true): boolean {
  const r = ruleOf(db, k); if (!r) return OFF.has(k) ? false : def;
  if (r.mode === 'none') return false; if (r.mode === 'all') return true;
  return r.mode === 'only' ? listed(r, me, role) : def && !listed(r, me, role);
}
