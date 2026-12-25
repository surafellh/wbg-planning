import { Children, Fragment, createContext, isValidElement, useContext, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GENERAL_GUIDES, pickQA } from './helpContent';
import { useData } from './data';
import { Link, useLocation } from 'react-router-dom';
import { pct } from './calc';
import { SPACE } from './supabase';

export function Pill({ tone = 'none', children }: { tone?: string; children: ReactNode }) { return <span className={'pill ' + tone}>{children}</span>; }
export function Bar({ p, tone }: { p: number | null; tone?: string }) {
  const w = p == null ? 0 : Math.max(0, Math.min(1, p)) * 100;
  return <span className="bar" role="img" aria-label={pct(p)}><i style={{ width: w + '%' }} className={tone || (p == null ? '' : p >= .95 ? 'good' : p >= .7 ? 'warn' : 'bad')} /></span>;
}
/** Stands where a score would be, for a level above the person: they read what it aims for, not how it is doing. */
export function Above({ size = 38 }: { size?: number }) { return <span data-tip="Above you: its results are not shown" aria-label="Above you, results not shown" style={{ width: size, height: size, flex: 'none', display: 'inline-grid', placeItems: 'center', borderRadius: '50%', border: '1px dashed var(--line2)', color: 'var(--muted)', fontSize: 11 }}>▲</span>; }
export function Ring({ p, size = 44 }: { p: number | null; size?: number }) {
  const r = size / 2 - 4, c = 2 * Math.PI * r, v = p == null ? 0 : Math.max(0, Math.min(1, p));
  const tone = p == null ? 'var(--line2)' : p >= .95 ? 'var(--good)' : p >= .7 ? 'var(--warn)' : 'var(--bad)';
  return <svg width={size} height={size} className="ring" aria-label={pct(p)}><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth="4" strokeDasharray={`${c * v} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    <text x="50%" y="54%" textAnchor="middle" dominantBaseline="middle" fontSize={size < 40 ? 9 : 11} fontWeight="700" fill="currentColor">{p == null ? '—' : Math.round(v * 100)}</text></svg>;
}
export function Tile({ v, label, tone, sub }: { v: ReactNode; label: string; tone?: string; sub?: ReactNode }) { return <div className={'tile ' + (tone || '')}><div className="tv">{v}</div><div className="tl">{label}</div>{sub && <div className="ts">{sub}</div>}</div>; }

/** Print the page (or, with `only`, just the open window such as key result details) — the browser offers "Save as PDF". */
export function printNow(only?: 'overlay') {
  let zone: HTMLDivElement | null = null;
  const win = only ? Array.from(document.querySelectorAll('.overlay .modal, .overlay .drawer')).pop() as HTMLElement | undefined : undefined;
  if (win) {
    // copy just the open window into a print zone (with the current values of its fields)
    zone = document.createElement('div'); zone.id = 'printzone'; zone.appendChild(win.cloneNode(true)); document.body.appendChild(zone);
    const a = win.querySelectorAll('input,select,textarea'), b = zone.querySelectorAll('input,select,textarea');
    a.forEach((el, i) => { const c = b[i] as HTMLInputElement; const o = el as HTMLInputElement; if (!c) return; if (o.type === 'checkbox' || o.type === 'radio') c.checked = o.checked; else c.value = o.value; });
    document.body.classList.add('print-zone');
  }
  const done = () => { document.body.classList.remove('print-zone'); zone?.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50);
}
export const PrintBtn = ({ only, sm }: { only?: 'overlay'; sm?: boolean }) => <button className={'btn noprint' + (sm ? ' sm' : '')} title="Print, or choose “Save as PDF” as the printer" onClick={() => printNow(only)}>⎙ Print / PDF</button>;
/** Header that only appears on paper: what this is, for which unit, when and by whom it was printed. */
export function PrintHead({ title }: { title: string }) {
  const { db, unit, me } = useData();
  const u = db?.org_units.find(x => x.id === unit)?.name;
  let per = ''; try { const p = JSON.parse(localStorage.getItem('wbg.period') || 'null'); if (p?.t) per = periodLabel(p); } catch { /* ignore */ }
  return <div className="printhead"><div className="ph1"><b>WBG Planning &amp; Performance</b>{SPACE === 'demo' && <span className="phdemo">DEMO — practice data, not real</span>}</div>
    <div className="ph2"><span><b>{title}</b>{u ? ` · ${u}` : ''}</span><span>{per && `Period setting: ${per} · `}Printed {new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}{me?.holder_name ? ` by ${me.holder_name}` : ''}</span></div></div>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
    <div className="mh"><h3>{title}</h3><PrintBtn only="overlay" sm /><button className="x" onClick={onClose} aria-label="Close">×</button></div><div className="mb"><PrintHead title={title} />{children}</div></div></div>;
}
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return <div className="overlay right" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><aside className="drawer" role="dialog" aria-label={title}>
    <div className="mh"><h3>{title}</h3><PrintBtn only="overlay" sm /><button className="x" onClick={onClose} aria-label="Close">×</button></div><div className="mb"><PrintHead title={title} />{children}</div></aside></div>;
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map(([v, l]) => <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

/** Unit selector for Group roles. With `allowAll` (pages that can show the whole group) it also offers "All units — Group view". */
export function UnitPicker({ allowAll }: { allowAll?: boolean } = {}) {
  const { can, units, unit, setUnit, allUnits, setAllUnits, scopeKind, setScopeKind } = useData();
  if (!can('seeGroup')) return null;
  const all = !!allowAll && allUnits;
  // On pages that can combine units, the first options pick a group of units; the rest pick one unit.
  const sel = <select value={all ? '*' + scopeKind : unit || ''} onChange={e => { const v = e.target.value; if (v.startsWith('*')) setScopeKind(v.slice(1) as any); else { setUnit(v); if (allowAll) setAllUnits(false); } }} aria-label="Unit">
    {allowAll && <optgroup label="Combined"><option value="*all">All units</option><option value="*business">Business units only</option><option value="*function">Group functions only</option></optgroup>}
    {[['business', 'Business units'], ['function', 'Group functions']].map(([k, l]) => { const us = units.filter(u => (u.unit_type === 'business' ? 'business' : 'function') === k); return us.length ? <optgroup key={k} label={l}>{us.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup> : null; })}</select>;
  return <label className="scope"><span>{allowAll ? 'Units' : 'Unit'}</span>{sel}</label>;
}

export function Cmd({ children, right }: { children?: ReactNode; right?: ReactNode }) { return <div className="cmdbar"><UnitPicker />{children}<span className="sp" />{right}</div>; }

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }

export function NumIn({ value, onChange, w = 90, disabled }: { value: number | null | undefined; onChange: (v: number | null) => void; w?: number; disabled?: boolean }) {
  const [t, setT] = useState(value == null ? '' : String(value));
  useEffect(() => { setT(value == null ? '' : String(value)); }, [value]);
  return <input className="num" style={{ width: w }} inputMode="decimal" value={t} disabled={disabled} onChange={e => setT(e.target.value)} onBlur={() => { const v = t.trim() === '' ? null : Number(t.replace(/,/g, '')); if (v == null || !isNaN(v)) onChange(v); else setT(value == null ? '' : String(value)); }} />;
}

/* ---------------- help: one floating button, content cascades ---------------- */
type HelpCtxT = { open: boolean; setOpen: (b: boolean) => void; target: HTMLElement | null };
const HelpCtx = createContext<HelpCtxT | null>(null);

const flat = (n: ReactNode): ReactNode[] => Children.toArray(n).flatMap(c => isValidElement(c) && c.type === Fragment ? flat((c.props as any).children) : [c]);
const isTag = (n: ReactNode, t: string) => isValidElement(n) && n.type === t;
/** A list whose items all start with a bold lead-in ("<b>Targets</b> — ...") becomes a nested, collapsible list. */
function Cascade({ nodes }: { nodes: ReactNode[] }) {
  return <>{nodes.map((n, i) => {
    if (isTag(n, 'ul') || isTag(n, 'ol')) {
      const items = flat((n as ReactElement<any>).props.children);
      if (items.length > 1 && items.every(li => isTag(li, 'li') && isTag(flat((li as ReactElement<any>).props.children)[0], 'b'))) {
        return <div key={i} className="hp-sub">{items.map((li, j) => { const kids = flat((li as ReactElement<any>).props.children); return <details key={j} className="hp-item"><summary>{(kids[0] as ReactElement<any>).props.children}</summary><div>{kids.slice(1).map((k, x) => <Fragment key={x}>{typeof k === 'string' ? k.replace(/^\s*[—–:-]\s*/, '') : k}</Fragment>)}</div></details>; })}</div>;
      }
    }
    return <Fragment key={i}>{n}</Fragment>;
  })}</>;
}
/** The page's help, split at each <h3> into collapsible sections (the first one starts open). */
function HelpBody({ children }: { children: ReactNode }) {
  const nodes = flat(children); const secs: { title: string; body: ReactNode[] }[] = [];
  nodes.forEach(n => { if (isTag(n, 'h3')) secs.push({ title: String(flat((n as ReactElement<any>).props.children).join('')), body: [] }); else { if (!secs.length) secs.push({ title: 'About this page', body: [] }); secs[secs.length - 1].body.push(n); } });
  return <>{secs.map((x, i) => <details key={i} className="hp-grp" open={i === 0}><summary><b>{x.title}</b></summary><div className="hp-bd"><Cascade nodes={x.body} /></div></details>)}</>;
}
function usePageHelp(children: ReactNode) {
  const h = useContext(HelpCtx); const [has, setHas] = useState(false);
  useEffect(() => { document.body.dataset.pagehelp = String((Number(document.body.dataset.pagehelp) || 0) + 1); setHas(true); return () => { document.body.dataset.pagehelp = String(Math.max(0, (Number(document.body.dataset.pagehelp) || 1) - 1)); }; }, []);
  return has && h?.open && h.target ? createPortal(<HelpBody>{children}</HelpBody>, h.target) : null;
}
export function HelpProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false); const [min, setMin] = useState(false); const [target, setTarget] = useState<HTMLElement | null>(null); const loc = useLocation();
  const [title, setTitle] = useState(''); const [q, setQ] = useState(''); const [shown, setShown] = useState(1); const { me } = useData();
  const qa = pickQA(loc.pathname); const first = String(me?.holder_name || '').split(/\s+/)[0] || 'there';
  useEffect(() => {
    if (!open) return;
    const run = () => {
      const root = document.querySelector('.hp-scroll'); if (!root) return; const t = q.trim().toLowerCase(); let n = 0;
      root.querySelectorAll<HTMLDetailsElement>('details.hp-grp').forEach(g => {
        let any = !t; g.querySelectorAll<HTMLDetailsElement>('details.hp-item').forEach(it => { const m = !t || (it.textContent || '').toLowerCase().includes(t); it.style.display = m ? '' : 'none'; if (m && t) it.open = true; });
        if (t) any = (g.textContent || '').toLowerCase().includes(t);
        g.style.display = any ? '' : 'none'; if (any && t) g.open = true; if (any) n++;
      });
      setShown(n);
    };
    run(); const id = window.setTimeout(run, 120); return () => window.clearTimeout(id);
  }, [q, open, target, loc.pathname]);
  useEffect(() => { if (open) setTitle(document.querySelector('main h1, h1')?.textContent || ''); }, [open, loc.pathname]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  return <HelpCtx.Provider value={{ open, setOpen, target }}>{children}
    {!open && <button className="help-fab" onClick={() => setOpen(true)} aria-label="Open help" aria-haspopup="dialog"><span aria-hidden="true">?</span><b>Help</b></button>}
    {open && <aside className={'help-panel' + (min ? ' min' : '')} role="dialog" aria-label="Help">
      <div className="hp-head" onClick={min ? () => setMin(false) : undefined}><div><b>Help</b><small>{title ? 'You are on: ' + title : 'Guides'}</small></div>
        <div className="hp-btns"><button className="hp-x" onClick={e => { e.stopPropagation(); setMin(!min); }} aria-label={min ? 'Open help' : 'Minimise help'} title={min ? 'Open' : 'Minimise: see the whole page'}>{min ? '▢' : '–'}</button><button className="hp-x" onClick={e => { e.stopPropagation(); setOpen(false); setMin(false); }} aria-label="Close help">×</button></div></div>
      {!min && <div className="hp-scroll"><div className="hp-hi"><b>Hi {first}.</b> New here? Start with “The three areas” below. Ask me anything by typing a word, for example <i>password</i>, <i>target</i> or <i>approve</i>.</div>
        <input className="hp-q" type="search" autoComplete="off" placeholder="Search the help…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search the help" />
        {q.trim() && shown === 0 && <p className="note">Nothing found. Try fewer or different words.</p>}
        <div className="hp-sec">On this page</div><div ref={setTarget} className="helpb" /><PageHelpEmpty />
        {qa && <><div className="hp-sec">Questions you may have on {qa.name}</div>{qa.qa.map(([a, b]) => <details key={a} className="hp-grp"><summary><b>{a}</b></summary><div className="hp-bd"><p>{b}</p></div></details>)}</>}
        <div className="hp-sec">Finding your way</div>{GENERAL_GUIDES.map(g => <details key={g.title} className="hp-grp"><summary><b>{g.title}</b></summary><div className="hp-bd">{g.body}</div></details>)}</div>}
    </aside>}
  </HelpCtx.Provider>;
}
function PageHelpEmpty() { const h = useContext(HelpCtx); const [none, setNone] = useState(false); useEffect(() => { const t = window.setTimeout(() => setNone(!h?.target?.childElementCount), 60); return () => window.clearTimeout(t); }); return none ? <p className="note">This page has no guide of its own yet.</p> : null; }
/** Page frame: title, one-line description. Its `help` shows in the floating Help panel. */
export function Page({ title, desc, help, children, actions }: { title: string; desc?: string; help?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => { document.title = title + ' · WBG Planning'; }, [title]);
  return <>
    <PrintHead title={title} />
    <header className="hdr"><div style={{ flex: 1 }}><h1>{title}</h1>{desc && <p>{desc}</p>}</div>{actions}<PrintBtn /></header>
    <main>{children}</main>
    {help && <PageHelp>{help}</PageHelp>}
  </>;
}
function PageHelp({ children }: { children: ReactNode }) { return usePageHelp(children); }
/** For pages with their own header (Work and Insights pages): the help appears in the floating Help panel. */
export function HowItWorks({ children }: { children: ReactNode }) { return usePageHelp(children); }
/** Department / division filter inside the selected unit. */
export function OrgFilter({ value, onChange, label = 'Whole unit' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const { db, unit } = useData(); if (!db || !unit) return null;
  const walk = (id: string, d: number, out: { id: string; name: string }[]) => { db.org_units.filter(o => o.parent_id === id).sort((a, b) => a.sort - b.sort).forEach(o => { out.push({ id: o.id, name: '\u00a0\u00a0'.repeat(d) + o.name }); walk(o.id, d + 1, out); }); return out; };
  const list = walk(unit, 0, []);
  return <select value={value} onChange={e => onChange(e.target.value)} aria-label="Department or division"><option value="">{label}</option>{list.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>;
}

/* ---------------- periods ---------------- */
import { currentPeriod, periodOptions, periodLabel, type Period, type PT } from './calc';
export function usePeriod(def: PT = 'Q'): [Period, (p: Period) => void] {
  const [p, setP] = useState<Period>(() => { try { const s = JSON.parse(localStorage.getItem('wbg.period') || 'null'); if (s && s.t && s.n) return s; } catch { /* ignore */ } return currentPeriod(def); });
  const set = (x: Period) => { setP(x); try { localStorage.setItem('wbg.period', JSON.stringify(x)); } catch { /* ignore */ } };
  return [p, set];
}
export function PeriodPicker({ value, onChange, types = ['M', 'Q', 'H', 'Y'] }: { value: Period; onChange: (p: Period) => void; types?: PT[] }) {
  const names: Record<PT, string> = { M: 'Month', Q: 'Quarter', H: 'Half', Y: 'Year' };
  return <div className="row" style={{ gap: 6 }}>
    <Seg value={value.t} options={types.map(t => [t, names[t]] as [PT, string])} onChange={t => onChange({ ...currentPeriod(t), full: value.full })} />
    {value.t !== 'Y' && <select aria-label="Period" value={value.n} onChange={e => onChange({ t: value.t, n: Number(e.target.value), full: value.full })}>{periodOptions(value.t).map(o => <option key={o.n} value={o.n}>{periodLabel(o)}{o.n === currentPeriod(value.t).n ? ' (now)' : ''}</option>)}</select>}
    {value.t !== 'M' && <Seg value={value.full ? 'full' : 'sofar'} options={[['sofar', 'So far'], ['full', 'Whole ' + (value.t === 'Y' ? 'year' : value.t === 'H' ? 'half' : 'quarter')]]} onChange={v => onChange({ ...value, full: v === 'full' })} />}
  </div>;
}

/* ---------------- charts (plain SVG; hover shows values) ---------------- */
export type Series = { name: string; values: (number | null)[]; color: string; dashed?: boolean };
export function LineChart({ labels, series, height = 180, fmtY = (v: number) => String(Math.round(v)), pctAxis }: { labels: string[]; series: Series[]; height?: number; fmtY?: (v: number) => string; pctAxis?: boolean }) {
  const [hi, setHi] = useState<number | null>(null);
  const W = 640, H = height, L = 52, R = 12, T = 12, B = 24;
  const all = series.flatMap(s => s.values.filter(v => v != null) as number[]);
  const max = pctAxis ? Math.max(1, ...all) : Math.max(1, ...all) * 1.08, min = 0;
  const x = (i: number) => L + (labels.length <= 1 ? 0 : i * (W - L - R) / (labels.length - 1));
  const y = (v: number) => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  const ticks = [0, .25, .5, .75, 1].map(f => min + f * (max - min));
  return <div className="chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map(s => s.name).join(', ')} onMouseLeave={() => setHi(null)}>
    {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{fmtY(t)}</text></g>)}
    {labels.map((l, i) => <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--muted)">{l}</text>)}
    {series.map(s => { const pts = s.values.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean) as number[][]; return <g key={s.name}>
      <polyline fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '5 4' : undefined} points={pts.map(p => p.join(',')).join(' ')} />
      {s.values.map((v, i) => v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={hi === i ? 4.5 : 3} fill={s.color} stroke="var(--panel)" strokeWidth="2" />)}</g>; })}
    {labels.map((_, i) => <rect key={i} x={x(i) - (W - L - R) / Math.max(1, labels.length - 1) / 2} y={T} width={(W - L - R) / Math.max(1, labels.length - 1)} height={H - T - B} fill="transparent" onMouseEnter={() => setHi(i)} />)}
    {hi != null && <line x1={x(hi)} x2={x(hi)} y1={T} y2={H - B} stroke="var(--line2)" />}
  </svg>
    <div className="legend">{series.map(s => <span key={s.name}><i style={{ background: s.color }} />{s.name}{hi != null && s.values[hi] != null ? ': ' + fmtY(s.values[hi] as number) : ''}</span>)}{hi != null && <b>{labels[hi]}</b>}</div></div>;
}
export function BarChart({ labels, series, height = 190, fmtY = (v: number) => String(Math.round(v)) }: { labels: string[]; series: Series[]; height?: number; fmtY?: (v: number) => string }) {
  const [hi, setHi] = useState<number | null>(null);
  const W = 640, H = height, L = 52, R = 8, T = 10, B = 24;
  const all = series.flatMap(s => s.values.filter(v => v != null) as number[]); const max = Math.max(1, ...all) * 1.08;
  const gw = (W - L - R) / Math.max(1, labels.length), bw = Math.max(3, Math.min(22, (gw - 6) / series.length - 2));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  return <div className="chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map(s => s.name).join(', ')} onMouseLeave={() => setHi(null)}>
    {[0, .25, .5, .75, 1].map((f, i) => <g key={i}><line x1={L} x2={W - R} y1={y(f * max)} y2={y(f * max)} stroke="var(--line)" /><text x={L - 6} y={y(f * max) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{fmtY(f * max)}</text></g>)}
    {labels.map((l, i) => { const x0 = L + i * gw + (gw - series.length * (bw + 2)) / 2; return <g key={i} onMouseEnter={() => setHi(i)}>
      <rect x={L + i * gw} y={T} width={gw} height={H - T - B} fill={hi === i ? 'var(--sunk)' : 'transparent'} />
      {series.map((s, j) => { const v = s.values[i]; if (v == null) return null; const h = Math.max(0, (H - B) - y(Math.max(0, v))); return <rect key={j} x={x0 + j * (bw + 2)} y={(H - B) - h} width={bw} height={h} rx={Math.min(4, bw / 2)} fill={s.color} opacity={s.dashed ? .45 : 1} />; })}
      <text x={L + i * gw + gw / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--muted)">{l.length > 12 ? l.slice(0, 11) + '…' : l}</text></g>; })}
  </svg>
    <div className="legend">{series.map(s => <span key={s.name}><i style={{ background: s.color, opacity: s.dashed ? .45 : 1 }} />{s.name}{hi != null && s.values[hi] != null ? ': ' + fmtY(s.values[hi] as number) : ''}</span>)}{hi != null && <b>{labels[hi]}</b>}</div></div>;
}
/** Horizontal stacked bar of status counts. */
export function StatusStack({ counts, compact }: { counts: { label: string; n: number; tone: string }[]; compact?: boolean }) {
  const tot = counts.reduce((s, c) => s + c.n, 0) || 1;
  const bar = <div className="stack-bar">{counts.filter(c => c.n).map(c => <i key={c.label} className={c.tone} style={{ width: (c.n / tot * 100) + '%' }} title={`${c.label}: ${c.n}`} />)}</div>;
  if (compact) return <div title={counts.map(c => `${c.label}: ${c.n}`).join(' · ')}>{bar}<div className="mini" style={{ marginTop: 3 }}>{counts.slice(0, 3).map(c => `${c.n} ${c.label.toLowerCase()}`).join(' · ')}</div></div>;
  return <div>{bar}
    <div className="legend">{counts.map(c => <span key={c.label}><i className={c.tone} />{c.label} {c.n}</span>)}</div></div>;
}
export function StatePill({ s }: { s: { label: string; tone: string } }) { return <Pill tone={s.tone}>{s.label}</Pill>; }

/** Two views of one page (e.g. Strategy map / Cascade & owners): tabs that switch route. */
export function ViewTabs({ items }: { items: [string, string, string?][] }) {
  const loc = useLocation();
  return <div className="vtabs">{items.map(([to, label, tip]) => <Link key={to} to={to} className={loc.pathname === to ? 'on' : ''} data-tip={tip}>{label}</Link>)}</div>;
}

/** "⋯" menu holding the actions of a row, so rows stay readable. */
export type MenuItem = { label: string; onClick: () => void; danger?: boolean; tip?: string; hidden?: boolean };
export function MoreMenu({ items, label = 'More actions' }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const h = () => setOpen(false); const t = setTimeout(() => document.addEventListener('click', h), 0); return () => { clearTimeout(t); document.removeEventListener('click', h); }; }, [open]);
  const vis = items.filter(i => !i.hidden); if (!vis.length) return null;
  return <span className="more" onClick={e => e.stopPropagation()}><button className="morebtn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>⋯</button>
    {open && <span className="moremenu" role="menu">{vis.map(i => <button key={i.label} role="menuitem" className={i.danger ? 'danger' : ''} data-tip={i.tip} onClick={() => { setOpen(false); i.onClick(); }}>{i.label}</button>)}</span>}</span>;
}

/** A split of 100%: one coloured segment per part, with the total checked. */
const SPLIT_COLORS = ['#4f7cac', '#c9a227', '#5a9e6f', '#b5654a', '#8a6fb0', '#3f9aa6', '#a3804b', '#6b7a8f'];
export function WeightSplit({ parts, label, compact }: { parts: { name: string; w: number | null }[]; label?: string; compact?: boolean }) {
  if (!parts.length) return null;
  const set = parts.filter(p => p.w != null); const tot = set.reduce((a, p) => a + Number(p.w), 0); const eq = !set.length;
  const shown = parts.map(p => ({ ...p, v: eq ? 100 / parts.length : Number(p.w || 0) }));
  const ok = eq || Math.round(tot) === 100;
  return <div className={'wsplit' + (compact ? ' compact' : '')}>{label && <span className="wsl">{label}</span>}
    <span className="wbar">{shown.map((p, i) => <i key={i} style={{ width: Math.max(0, p.v) / Math.max(100, eq ? 100 : tot) * 100 + '%', background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} data-tip={`${p.name} — ${Math.round(p.v * 10) / 10}%${eq ? ' (equal, no weights set)' : ''}`} />)}</span>
    <span className={'wtot ' + (ok ? 'ok' : 'bad')} data-tip={eq ? 'No weights set — each counts equally' : ok ? 'Weights add up to 100%' : `Weights add up to ${Math.round(tot * 10) / 10}% — they should add up to 100%`}>{eq ? 'equal' : Math.round(tot) + '%'}{ok ? ' ✓' : ' ⚠'}</span></div>;
}
export const splitColor = (i: number) => SPLIT_COLORS[i % SPLIT_COLORS.length];
