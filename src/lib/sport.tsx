import { useEffect, useState } from 'react';
import { useData } from './data';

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

/** Happiness messages, one per day for everyone (same message for the whole group on a given day). */
export const HAPPY = [
  'Your health is your first job. Protect it, and everything else gets easier.',
  'Five minutes of movement twice a day becomes a habit — and a habit becomes a healthier you.',
  'Love the work you do, and do it well. Pride in small things is the start of big things.',
  'Smile at a colleague today. Happiness grows when it is shared.',
  'Rest your eyes, breathe deeply, drink water. Taking care of yourself is not a break from work — it is part of it.',
  'Celebrate one small win today, yours or a teammate\'s.',
  'A happy life is built one good day at a time. Make today one of them.',
  'Stand up, stretch, walk a little. Your body carries you every day — thank it.',
  'Be kind to yourself when things are hard. Progress, not perfection.',
  'Enjoy the people around you. A good team makes every day lighter.',
  'Do what you love, and love what you do. That is how work becomes meaningful.',
  'Make exercise like brushing your teeth — something you simply do every day.',
  'Go home with energy for your family. Balance is part of success.',
  'Say thank you to someone today. Gratitude makes both of you happier.',
];
export function happyToday(d = new Date()) { const day = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000); return HAPPY[((day % HAPPY.length) + HAPPY.length) % HAPPY.length]; }

/** Happiness message card, always on the Today page. */
export function HappyCard() {
  const now = useNow();
  return <section className="lsec"><h3>Today's happiness message · from the CHO</h3>
    <div className="lcard row" style={{ gap: 16, alignItems: 'center' }}><span style={{ fontSize: 30 }} aria-hidden>😊</span><span style={{ flex: 1 }}><b style={{ fontSize: 16 }}>{happyToday(now)}</b><div className="mini">— {CHO_SIGN}</div></span></div></section>;
}

export const CHO_SIGN = 'Chief Happiness Officer, Wagwago Business Group';

/** Pop-up with today's happiness message from the CHO, shown once a day when an employee opens the app. */
export function HappyPopup() {
  const key = 'cho-happy-' + new Date().toDateString();
  const [open, setOpen] = useState(() => { try { return !localStorage.getItem(key); } catch { return true; } });
  if (!open) return null;
  const close = () => { setOpen(false); try { localStorage.setItem(key, '1'); } catch { /* storage not available */ } };
  return <div className="overlay" style={{ alignItems: 'center' }} onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-label="Happiness message from the CHO" style={{ width: 'min(460px,100%)', padding: '26px 26px 20px', textAlign: 'center' }}>
      <div style={{ fontSize: 40 }} aria-hidden>😊</div>
      <div className="mini" style={{ fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', margin: '6px 0 10px' }}>A message from your CHO</div>
      <p style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.4, margin: '0 0 12px' }}>{happyToday()}</p>
      <p className="mini" style={{ margin: '0 0 18px' }}>— {CHO_SIGN}</p>
      <button className="btn pri" onClick={close} autoFocus>Thank you 💚</button>
    </div></div>;
}

/** Short lessons on how we plan — one per day on Today, and alternating with jokes in the corner card. */
export const LESSONS: { t: string; b: string }[] = [
  { t: 'What is strategy?', b: 'Strategy is our choice of where we want to go and how we will win — and also what we will NOT do. It tells everyone which work matters most.' },
  { t: 'What is planning?', b: 'Planning turns strategy into action: who does what, by when, with which resources. A goal without a plan is only a wish.' },
  { t: 'Plan your own day', b: 'Every one of us should plan our own daily activities. Take 5 minutes in the morning: list your top 3 tasks, link them to your weekly plan, and start with the most important one.' },
  { t: 'What is an OKR?', b: 'OKR means Objectives and Key Results. The Objective says WHAT we want to achieve; the Key Results are 2–5 measurable results that show HOW we know we got there.' },
  { t: 'What is a KPI?', b: 'A KPI (Key Performance Indicator) is a number we watch regularly to see if work is healthy — like time to recruit, on-time reports or monthly sales.' },
  { t: 'OKR or KPI?', b: 'A KPI tells us how things are running today. An OKR is a push to improve something important. When a KPI looks bad, an OKR can be set to fix it.' },
  { t: 'From strategy to your day', b: 'Group strategy → unit OKRs → your OKRs → monthly deliverables → weekly plan → today\'s tasks. Every small task you finish moves the whole Group forward.' },
  { t: 'A good Key Result', b: 'A good Key Result is a number with a deadline: "Recruit within 35 days on average by June" — not "improve recruitment".' },
  { t: 'Plan the week on Friday', b: 'Update your weekly plan on Friday and your progress on Saturday. A clear plan on Monday morning saves hours during the week.' },
  { t: 'Why measure?', b: 'What gets measured gets managed. Updating your progress on time helps your team see problems early and help you.' },
  { t: 'Focus', b: 'Strategy is also saying no. If everything is a priority, nothing is. Pick your top 3 for today and finish them.' },
  { t: 'Your result counts', b: 'Your performance is 70% OKR achievement and 30% behaviour (360°). Plan well, deliver on time, and help your colleagues.' },
];
export function lessonToday(d = new Date()) { const day = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000); return LESSONS[((day % LESSONS.length) + LESSONS.length) % LESSONS.length]; }

/** Lesson of the day on the Today page. */
export function LessonCard() {
  const now = useNow(); const l = lessonToday(now);
  return <section className="lsec"><h3>Learn with us · {l.t}</h3>
    <div className="lcard row" style={{ gap: 16, alignItems: 'center' }}><span style={{ fontSize: 30 }} aria-hidden>📘</span><span style={{ flex: 1 }}><b style={{ fontSize: 15 }}>{l.b}</b><div className="mini">— Corporate Strategy Office</div></span></div></section>;
}

/** "Do you know?" questions built live from the Group's vision, mission, values and pillars in the Strategy builder. */
type Quiz = { q: string; a: string };
export function useQuiz(): Quiz[] {
  const { db } = useData(); if (!db) return [];
  const g = db.org_units.find(o => o.kind === 'group'); const st = db.strategy_statements.find(x => x.unit_id === g?.id);
  const out: Quiz[] = [];
  if (st?.vision) out.push({ q: 'Do you know the vision of Wagwago Business Group?', a: st.vision });
  if (st?.mission) out.push({ q: 'Do you know the mission of Wagwago Business Group?', a: st.mission });
  const vals: { name: string; text?: string }[] = Array.isArray(st?.values) ? st.values.filter(v => v && v.name) : [];
  if (vals.length) out.push({ q: `Wagwago Business Group has ${vals.length} core values. Can you name them all?`, a: vals.map(v => v.name).join(' · ') });
  vals.forEach(v => { if (v.text) out.push({ q: `Our core value "${v.name}" — what does it mean in our daily work?`, a: v.text }); });
  const pil = [...(db.group_pillars || [])].sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(p => String(p.name));
  if (pil.length) out.push({ q: `Our Group strategy stands on ${pil.length} strategic pillars. Can you name them?`, a: pil.join(' · ') });
  return out;
}

/** Short, clean jokes from the CHO — a smile every few hours. */
export const JOKES = [
  'Why did the spreadsheet go to therapy? It had too many issues it couldn\'t cell-ve.',
  'I told my computer I needed a break. It said: "No problem — I\'ll go to sleep."',
  'Why don\'t calendars ever win races? Their days are numbered.',
  'My boss said "think outside the box". So I moved my desk to the corridor.',
  'Why did the scarecrow get promoted? He was outstanding in his field.',
  'I\'m reading a book about anti-gravity. It\'s impossible to put down.',
  'Why did the coffee file a police report? It got mugged.',
  'Teamwork is when everyone does what I say. — Every manager, secretly.',
  'Why was the computer cold? It left its Windows open.',
  'Parallel lines have so much in common. It\'s a shame they\'ll never meet.',
  'Why did the KPI break up with the target? It felt it was always being measured.',
  'I tried to catch fog yesterday. Mist.',
  'Why did the pencil stay calm in the meeting? It knew how to get to the point.',
  'What do you call a meeting with no coffee? A very long silence.',
  'My plan for today: be productive. My plan for the next 5 minutes: think about lunch.',
  'Why did the bicycle fall over? It was two-tired.',
  'Why don\'t eggs tell jokes? They\'d crack each other up.',
  'The early bird gets the worm. The second mouse gets the cheese.',
  'Why did the budget go to the gym? To get in better shape before the review.',
  'I asked the elevator for advice. It said: "Take it step by step." Wrong department.',
];
const JOKE_FIRST_MIN = 60, JOKE_EVERY_MIN = 180;

/** A joke card in the corner: first one hour after opening the app, then every 3 hours, on workdays 8:00–18:00. */
export function JokeToast() {
  const now = useNow(); const [joke, setJoke] = useState<string | null>(null); const [shown, setShown] = useState(false); const quiz = useQuiz();
  useEffect(() => {
    if (joke || !isWorkday(now) || now.getHours() < 8 || now.getHours() >= 18 || current(now)) return;
    let last = 0; try { last = Number(localStorage.getItem('cho-joke-last') || 0); } catch { /* storage not available */ }
    if (!last) { last = now.getTime() - (JOKE_EVERY_MIN - JOKE_FIRST_MIN) * 60000; try { localStorage.setItem('cho-joke-last', String(last)); } catch { /* */ } }
    if (now.getTime() - last < JOKE_EVERY_MIN * 60000) return;
    let i = 0; try { i = Number(localStorage.getItem('cho-joke-i') || 0); localStorage.setItem('cho-joke-i', String(i + 1)); localStorage.setItem('cho-joke-last', String(now.getTime())); } catch { i = Math.floor(Math.random() * JOKES.length * 3); }
    const k = Math.floor(i / 3); setShown(false);
    setJoke(i % 3 === 0 ? 'J' + JOKES[k % JOKES.length] : i % 3 === 1 || !quiz.length ? 'L' + (k % LESSONS.length) : 'Q' + (k % quiz.length));
  }, [now, joke, quiz.length]);
  if (!joke) return null;
  return <div role="status" className="lcard" style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 60, width: 'min(340px, calc(100vw - 36px))', boxShadow: '0 12px 40px rgba(0,0,0,.22)', borderColor: 'var(--accent)' }}>
    {joke[0] === 'Q' && quiz[Number(joke.slice(1))] ? <>
      <div className="mini" style={{ fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', marginBottom: 6 }}>🤔 Do you know? · from your CHO</div>
      <p style={{ margin: '0 0 10px', fontWeight: 700, lineHeight: 1.4 }}>{quiz[Number(joke.slice(1))].q}</p>
      {shown ? <p style={{ margin: '0 0 12px', lineHeight: 1.45, background: 'var(--chip)', borderRadius: 10, padding: '8px 10px' }}>{quiz[Number(joke.slice(1))].a}</p> : <p className="mini" style={{ margin: '0 0 12px' }}>Think of your answer first, then check.</p>}
      <div className="row" style={{ gap: 8 }}>{!shown && <button className="btn sm" onClick={() => setShown(true)}>Show answer</button>}<button className="btn sm pri" onClick={() => setJoke(null)}>{shown ? 'I knew it 👍' : 'Later'}</button></div></> : joke[0] === 'J' ? <>
      <div className="mini" style={{ fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', marginBottom: 6 }}>😄 Smile break · from your CHO</div>
      <p style={{ margin: '0 0 12px', fontWeight: 600, lineHeight: 1.4 }}>{joke.slice(1)}</p>
      <button className="btn sm pri" onClick={() => setJoke(null)}>Ha ha 😄</button></> : <>
      <div className="mini" style={{ fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', marginBottom: 6 }}>📘 {(LESSONS[Number(joke.slice(1))] || LESSONS[0]).t}</div>
      <p style={{ margin: '0 0 6px', fontWeight: 600, lineHeight: 1.4 }}>{(LESSONS[Number(joke.slice(1))] || LESSONS[0]).b}</p>
      <p className="mini" style={{ margin: '0 0 12px' }}>— Corporate Strategy Office</p>
      <button className="btn sm pri" onClick={() => setJoke(null)}>Got it 👍</button></>}
  </div>;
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
    🏃 <b>Sport time ({label(on)})</b> — take {SPORT_MINUTES} minutes: stand up, stretch and rest your eyes. <i>{happyToday(now)}</i> <button className="btn sm" onClick={close}>Done</button>
  </div>;
}
