import { useEffect, useState } from 'react';
import { useData } from './data';
import { sb } from './supabase';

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
/** Daily question: multiple choice, one per day for everyone. a = index of the right option. */
type DQ = { q: string; o: string[]; a: number; why: string; topic: string };
const DAILY: DQ[] = [
  { topic: 'Strategy', q: 'What is strategy?', o: ['A list of daily tasks', 'Our choice of where to go, how to win, and what not to do', 'The annual budget', 'The organisation chart'], a: 1, why: 'Strategy is about choices: where we play, how we win — and what we will not do.' },
  { topic: 'Strategy', q: 'Which generic strategy does Wagwago Business Group follow as a Group?', o: ['Cost leadership', 'Growth', 'Retrenchment', 'Stability only'], a: 1, why: 'As a Group, WBG follows a growth strategy; business units have their own (e.g. cost leadership, differentiation).' },
  { topic: 'Strategy', q: 'Which strategy does Wagwago Electric follow?', o: ['Differentiation', 'Cost leadership', 'Focus on luxury', 'Divestment'], a: 1, why: 'Wagwago Electric competes on cost leadership.' },
  { topic: 'Strategy', q: 'Niyat (IT and consultancy) and Geez EdTech mainly compete through…', o: ['Lowest price', 'Differentiation', 'Copying competitors', 'Volume only'], a: 1, why: 'They follow a differentiation strategy — being different and better for the client.' },
  { topic: 'Strategy', q: 'What period does the current WBG Group strategy cover?', o: ['2015–2020 E.C.', '2018–2023 E.C.', '2020–2025 E.C.', 'One year only'], a: 1, why: 'The Group strategy runs from 2018 to 2023 E.C. — WBG\'s first Group strategy.' },
  { topic: 'Strategy', q: 'A good strategy also says…', o: ['Yes to every opportunity', 'What we will NOT do', 'Nothing about the customer', 'Only the budget'], a: 1, why: 'Focus means saying no. If everything is a priority, nothing is.' },
  { topic: 'Planning', q: 'What is planning?', o: ['Turning strategy into action: who does what, by when, with which resources', 'Writing the vision', 'Hiring staff', 'Auditing last year'], a: 0, why: 'Planning turns strategy into action. A goal without a plan is only a wish.' },
  { topic: 'Planning', q: 'When should you update your weekly plan?', o: ['Once a month', 'On Friday, with progress on Saturday', 'Only when asked', 'At the end of the year'], a: 1, why: 'Update the weekly plan on Friday and your progress on Saturday.' },
  { topic: 'Planning', q: 'What is the best way to start your working day?', o: ['Check social media', 'List your top 3 tasks linked to your weekly plan', 'Wait for instructions', 'Start with the easiest task'], a: 1, why: 'Every one of us plans our own day: top 3 tasks, linked to the weekly plan, most important first.' },
  { topic: 'Planning', q: 'What is the right order of the cascade?', o: ['Tasks → OKRs → strategy', 'Group strategy → unit OKRs → your OKRs → deliverables → weekly plan → daily tasks', 'Budget → vision → tasks', 'Weekly plan → strategy → pillars'], a: 1, why: 'Strategy cascades down; every finished task moves the whole Group forward.' },
  { topic: 'Planning', q: 'Which planning method does Wagwago use?', o: ['Balanced Scorecard', 'OKRs', 'No method', 'Six Sigma'], a: 1, why: 'Wagwago plans and measures with OKRs — Objectives and Key Results.' },
  { topic: 'Objectives', q: 'What does OKR stand for?', o: ['Office Key Rules', 'Objectives and Key Results', 'Operational Key Reports', 'Overall Key Ratings'], a: 1, why: 'Objective = WHAT we want to achieve; Key Results = HOW we know we got there.' },
  { topic: 'Objectives', q: 'Which is a good Key Result?', o: ['Improve recruitment', 'Work hard on HR', 'Recruit within 35 days on average by June', 'Be the best'], a: 2, why: 'A good Key Result is a number with a deadline.' },
  { topic: 'Objectives', q: 'How many Key Results should an objective usually have?', o: ['1', '2 to 5', '10 to 15', 'As many as possible'], a: 1, why: '2–5 measurable Key Results keep an objective focused.' },
  { topic: 'Objectives', q: 'An objective should be…', o: ['A number only', 'Qualitative, inspiring and clear — the WHAT', 'A daily task', 'A budget line'], a: 1, why: 'The objective describes what we want to achieve in words; key results carry the numbers.' },
  { topic: 'Objectives', q: 'What is a KPI?', o: ['A number we watch regularly to see if work is healthy', 'A type of objective', 'A meeting', 'A yearly bonus'], a: 0, why: 'A KPI (Key Performance Indicator) shows how things are running, e.g. on-time reports or sales.' },
  { topic: 'Objectives', q: 'What is the difference between a KPI and an OKR?', o: ['No difference', 'A KPI shows how things run; an OKR is a push to improve something important', 'OKRs are only for managers', 'KPIs are only for finance'], a: 1, why: 'When a KPI looks bad, an OKR can be set to fix it.' },
  { topic: 'Objectives', q: 'How is your annual performance made up at Wagwago?', o: ['100% attendance', '70% OKR achievement + 30% behaviour (360°)', '50% sales + 50% manager opinion', 'Only the manager\'s rating'], a: 1, why: 'OKR achievement counts 70 and the 360° behavioural evaluation 30, out of 100.' },
  { topic: 'Objectives', q: 'Why update progress on time in the planning app?', o: ['It is not important', 'So the team sees problems early and can help', 'Only for HR', 'To fill the screen'], a: 1, why: 'What gets measured gets managed — timely updates help everyone act early.' },
  { topic: 'Planning', q: 'Your weekly task is stuck because you need input from another department. What should you do first?', o: ['Wait quietly until Friday', 'Mark it Stuck, write the blocker and ask the person for help', 'Delete the task', 'Change the deadline without telling anyone'], a: 1, why: 'Flag blockers early and clearly so others can help in time.' },
  { topic: 'Planning', q: 'A new urgent task arrives in the middle of the week. What is the best response?', o: ['Drop everything else silently', 'Check its priority with your manager and adjust the weekly plan', 'Ignore it', 'Do it only if it is easy'], a: 1, why: 'Re-plan openly: agree priorities and update the plan so it stays true.' },
  { topic: 'Planning', q: 'What is a deliverable?', o: ['A wish', 'A concrete output due in a month, linked to a key result', 'A meeting', 'A department'], a: 1, why: 'Deliverables are the monthly outputs that move key results.' },
  { topic: 'Planning', q: 'Why link every weekly task to an activity or key result?', o: ['It is decoration', 'So the work counts towards the objectives it serves', 'To make the list longer', 'Only managers need it'], a: 1, why: 'Linked work shows how each task moves the strategy — and counts in your result.' },
  { topic: 'Leadership', q: 'What is the main job of a leader in planning?', o: ['Do all the work alone', 'Set clear goals, remove blockers and support the team to deliver', 'Only check attendance', 'Approve without reading'], a: 1, why: 'Leaders give direction, clear the way and develop people.' },
  { topic: 'Leadership', q: 'A team member misses a deadline for the first time. A good leader…', o: ['Shouts in the meeting', 'Talks privately, understands the cause and agrees a fix', 'Ignores it', 'Reports them to HR immediately'], a: 1, why: 'Praise in public, correct in private — and look for the cause first.' },
  { topic: 'Leadership', q: 'Which is the best way to delegate?', o: ['Give the task with no explanation', 'Explain the result expected, the deadline and the support available', 'Delegate only boring tasks', 'Take the task back at the first problem'], a: 1, why: 'Clear expectations and support make delegation work and grow people.' },
  { topic: 'Leadership', q: 'Good feedback is…', o: ['Vague and late', 'Specific, timely and about the behaviour, not the person', 'Only negative', 'Given once a year'], a: 1, why: 'Specific and timely feedback on behaviour helps people improve.' },
  { topic: 'Leadership', q: 'Leading by example means…', o: ['Telling others what to do', 'Doing yourself what you expect from the team', 'Being the loudest', 'Working only on big projects'], a: 1, why: 'People follow what leaders do more than what they say.' },
  { topic: 'Behaviour', q: 'Which behaviour shows accountability?', o: ['Blaming others when targets are missed', 'Owning your results, good or bad, and fixing what went wrong', 'Hiding problems', 'Waiting for someone else to act'], a: 1, why: 'Accountability is owning the result and acting on it.' },
  { topic: 'Behaviour', q: 'What does the 360° behavioural evaluation look at?', o: ['Only your sales', 'How you work with others, rated by manager, peers and team', 'Your attendance only', 'Your education'], a: 1, why: 'It covers 30 of 100 points and looks at behaviour seen from several sides.' },
  { topic: 'Behaviour', q: 'A colleague asks for help while you are busy. A good team player…', o: ['Ignores the request', 'Agrees a time to help, or points them to someone who can', 'Complains to others', 'Does their work for them every time'], a: 1, why: 'Teamwork is helping in a way that also keeps your own commitments.' },
  { topic: 'Behaviour', q: 'Which shows respect in meetings?', o: ['Using your phone while others speak', 'Arriving on time, listening and letting others finish', 'Interrupting to save time', 'Leaving early without notice'], a: 1, why: 'Respect for people includes respect for their time and ideas.' },
  { topic: 'Emotional intelligence', q: 'What is emotional intelligence?', o: ['Being very emotional', 'Understanding and managing your own emotions and those of others', 'A high IQ', 'Never showing feelings'], a: 1, why: 'EI = self-awareness, self-management, social awareness and relationship skills.' },
  { topic: 'Emotional intelligence', q: 'You feel angry after a tough comment in a meeting. The best first step is…', o: ['Reply immediately and loudly', 'Pause, breathe and respond calmly later if needed', 'Leave the meeting', 'Complain on social media'], a: 1, why: 'Self-management: pause before reacting so emotions do not take control.' },
  { topic: 'Emotional intelligence', q: 'Empathy at work means…', o: ['Agreeing with everyone', 'Trying to understand how a colleague feels and why', 'Feeling sorry for people', 'Avoiding difficult talks'], a: 1, why: 'Empathy is understanding others\' feelings and views — it builds trust.' },
  { topic: 'Emotional intelligence', q: 'Self-awareness helps you to…', o: ['Blame others', 'Know your strengths, weaknesses and triggers', 'Avoid feedback', 'Work longer hours'], a: 1, why: 'Knowing yourself is the base of emotional intelligence and growth.' },
  { topic: 'Emotional intelligence', q: 'A colleague seems stressed and quiet this week. What can you do?', o: ['Ignore it', 'Kindly ask if they are OK and offer support', 'Tell others about it', 'Give them more work'], a: 1, why: 'Social awareness: noticing and caring builds a happier team.' },
  { topic: 'Behavioral strategy', q: 'What is behavioral strategy?', o: ['Strategy for HR only', 'Using psychology to understand how people really make strategic decisions — and to improve them', 'A marketing campaign', 'Strategy without numbers'], a: 1, why: 'It brings cognitive and social psychology into strategy: biases, emotions and group dynamics shape decisions.' },
  { topic: 'Behavioral strategy', q: 'We keep funding a failing project because "we already spent so much". This is…', o: ['Good discipline', 'The sunk cost fallacy', 'Risk management', 'Growth strategy'], a: 1, why: 'Money already spent is gone; decide on future costs and benefits only.' },
  { topic: 'Behavioral strategy', q: 'Looking only for data that supports what we already believe is called…', o: ['Confirmation bias', 'Benchmarking', 'Due diligence', 'Synergy'], a: 0, why: 'Counter it by actively looking for evidence that could prove you wrong.' },
  { topic: 'Behavioral strategy', q: 'Our first-year plan assumed sales far above reality. Which bias is most likely?', o: ['Loss aversion', 'Overconfidence / planning fallacy', 'Status quo bias', 'Recency bias'], a: 1, why: 'Plans are often too optimistic. Use the "outside view": how did similar projects actually perform?' },
  { topic: 'Behavioral strategy', q: 'In a meeting everyone agrees quickly with the boss and nobody raises risks. This is…', o: ['Strong teamwork', 'Groupthink', 'Good governance', 'Alignment'], a: 1, why: 'Groupthink hides risks. Invite dissent, ask juniors first, or name a devil\'s advocate.' },
  { topic: 'Behavioral strategy', q: 'The first number mentioned in a budget talk strongly shapes the final figure. This is…', o: ['Anchoring', 'Forecasting', 'Benchmarking', 'Diversification'], a: 0, why: 'Anchoring: set your own estimate from data before hearing others\' numbers.' },
  { topic: 'Behavioral strategy', q: 'What is a "pre-mortem"?', o: ['A review after a project fails', 'Before deciding, imagine the plan has failed and list why', 'A medical check', 'A budget cut'], a: 1, why: 'A pre-mortem surfaces risks early and reduces overconfidence.' },
  { topic: 'Behavioral strategy', q: 'Preferring to keep things as they are, even when change is better, is…', o: ['Status quo bias', 'Prudence', 'Cost leadership', 'Agility'], a: 0, why: 'Ask: "If we were starting fresh today, would we choose this?"' },
  { topic: 'Behavioral strategy', q: 'Which practice improves the quality of strategic decisions?', o: ['Deciding alone and fast every time', 'Separating facts from opinions, considering alternatives and inviting challenge', 'Following the loudest voice', 'Copying competitors'], a: 1, why: 'Good process — options, evidence and challenge — beats gut feeling alone.' },
  { topic: 'Emotional intelligence', q: 'You made a mistake in a report your manager already shared. The emotionally intelligent move is…', o: ['Stay quiet and hope nobody notices', 'Blame the data you received', 'Tell your manager quickly, explain the fix and what you will check next time', 'Ask a colleague to correct it secretly'], a: 2, why: 'Owning mistakes early, calmly and with a fix builds trust.' },
  { topic: 'Emotional intelligence', q: 'Which is an example of active listening?', o: ['Repeating back what you heard and asking a question to check', 'Preparing your answer while the other person talks', 'Looking at your phone but nodding', 'Finishing their sentences for them'], a: 0, why: 'Active listening shows people they are heard and avoids misunderstandings.' },
  { topic: 'Emotional intelligence', q: 'You receive critical feedback on your work. What helps most?', o: ['Defend every point immediately', 'Thank the person, ask for examples, then decide what to improve', 'Ignore it', 'Give critical feedback back to them'], a: 1, why: 'Feedback is information. Listening first turns it into growth.' },
  { topic: 'Emotional intelligence', q: 'Two colleagues are in conflict and it affects the team. A good first step is…', o: ['Take one side', 'Tell the whole team about it', 'Wait until it goes away', 'Talk to each calmly and help them focus on the shared goal, not the person'], a: 3, why: 'Relationship management: move the talk from people to problems and goals.' },
  { topic: 'Emotional intelligence', q: 'Which sentence shows self-management under pressure?', o: ['"This is impossible, I give up."', '"I feel stressed. Let me list what matters most and do that first."', '"Someone else should do this."', '"I will work all night without breaks."'], a: 1, why: 'Name the feeling, then act on priorities: emotions inform you, they don\'t drive you.' },
  { topic: 'Emotional intelligence', q: 'A new colleague is quiet in meetings. How can you show social awareness?', o: ['Ask for their view directly and kindly', 'Assume they have no ideas', 'Speak for them', 'Ignore them so they don\'t feel pressured'], a: 0, why: 'Inviting quieter people in shows care and brings out more ideas.' },
  { topic: 'Emotional intelligence', q: 'What is a "trigger" in emotional intelligence?', o: ['A deadline', 'A machine part', 'Something that quickly sparks a strong emotion in you', 'A performance target'], a: 2, why: 'Knowing your triggers helps you pause before you react.' },
  { topic: 'Emotional intelligence', q: 'Saying "thank you" for a colleague\'s help in front of the team mainly builds…', o: ['Competition', 'Trust and motivation', 'Confusion', 'More meetings'], a: 1, why: 'Recognition is one of the cheapest and strongest ways to build a happy team.' },
  { topic: 'Emotional intelligence', q: 'Which of these is NOT part of emotional intelligence?', o: ['Self-awareness', 'Empathy', 'Memorising numbers quickly', 'Managing relationships'], a: 2, why: 'EI is about emotions — yours and others\' — not memory or IQ.' },
  { topic: 'Emotional intelligence', q: 'Before sending an angry email, a good habit is…', o: ['Send it fast while you remember everything', 'Copy everyone', 'Write it in capital letters', 'Wait, re-read it later, and talk in person if you can'], a: 3, why: 'Time and a face-to-face talk usually solve more than a hot email.' },
  { topic: 'Work-life balance', q: 'What does work-life balance mean?', o: ['Working fewer hours than everyone else', 'Giving healthy time and energy to work, family, health and rest', 'Never thinking about work at home', 'Working only when you feel like it'], a: 1, why: 'Balance is not equal hours — it is enough energy for every important part of life.' },
  { topic: 'Work-life balance', q: 'Why do we take the 5-minute exercise breaks at 10:30 and 4:00?', o: ['To waste time', 'To rest eyes and body so we stay healthy and focused', 'Because the system forces us', 'To leave early'], a: 1, why: 'Short breaks reduce eye strain and stiffness and bring focus back.' },
  { topic: 'Work-life balance', q: 'Which habit protects your evenings with family?', o: ['Answering every message at night', 'Taking all work home', 'Planning tomorrow\'s top 3 tasks before you leave the office', 'Skipping lunch to finish early'], a: 2, why: 'A short plan at the end of the day lets you switch off with a calm mind.' },
  { topic: 'Work-life balance', q: 'Working long hours every day for months usually leads to…', o: ['Burnout, mistakes and lower results', 'Higher quality work', 'More energy', 'Better health'], a: 0, why: 'Rest is part of performance. Tired people make more mistakes.' },
  { topic: 'Work-life balance', q: 'A sign of burnout is…', o: ['Feeling energised by new tasks', 'Constant tiredness, low motivation and feeling nothing you do matters', 'Taking a planned holiday', 'Enjoying lunch with colleagues'], a: 1, why: 'If you notice these signs, talk to your manager or the CHO early.' },
  { topic: 'Work-life balance', q: 'What helps most to finish work within working hours?', o: ['Doing many things at once', 'Saying yes to every request', 'Checking messages every 2 minutes', 'Prioritising, blocking focus time and limiting interruptions'], a: 3, why: 'Focus beats multitasking: one important task at a time.' },
  { topic: 'Work-life balance', q: 'Your annual leave is…', o: ['Only for emergencies', 'Time to rest and recharge — plan it and use it', 'A sign you are not committed', 'Better saved forever'], a: 1, why: 'Planned leave keeps you healthy and productive over the year.' },
  { topic: 'Work-life balance', q: 'How much sleep do most adults need to work well?', o: ['4–5 hours', 'About 7–9 hours', '10–12 hours', 'It does not matter'], a: 1, why: 'Good sleep improves memory, mood and decisions.' },
  { topic: 'Work-life balance', q: 'A colleague sends you work messages late every night. A healthy response is…', o: ['Agree kindly on times for urgent and non-urgent messages', 'Reply instantly every time', 'Block them', 'Complain to others'], a: 0, why: 'Clear agreements protect everyone\'s rest without hurting the work.' },
  { topic: 'Work-life balance', q: 'Which lunch break habit is best for your energy?', o: ['Eating at your desk while working', 'Skipping lunch', 'Stepping away from the screen, eating and moving a little', 'Drinking only coffee'], a: 2, why: 'A real break in the middle of the day restores energy for the afternoon.' },
];
const DISTRACT_VALUES = ['Bureaucracy', 'Secrecy', 'Short-term profit at any cost', 'Working alone', 'Waiting for instructions', 'Blame'];

/** Today's question: built-in questions plus questions from the Group's own values and pillars. */
function interleave(qs: DQ[]): DQ[] { const by = new Map<string, DQ[]>(); qs.forEach(q => (by.get(q.topic) || by.set(q.topic, []).get(q.topic)!).push(q)); const lists = [...by.values()]; const out: DQ[] = []; for (let i = 0; out.length < qs.length; i++) lists.forEach(l => { if (l[i]) out.push(l[i]); }); return out; }
export function useDailyQuestions(): DQ[] {
  const { db } = useData(); const out = [...DAILY]; if (!db) return interleave(out);
  const g = db.org_units.find(o => o.kind === 'group'); const st = db.strategy_statements.find(x => x.unit_id === g?.id);
  const vals: string[] = Array.isArray(st?.values) ? st.values.filter((v: { name?: string }) => v && v.name).map((v: { name: string }) => String(v.name)) : [];
  const pil = [...(db.group_pillars || [])].sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(p => String(p.name));
  vals.forEach((v, i) => { const wrong = DISTRACT_VALUES.filter(d => !vals.some(x => x.toLowerCase() === d.toLowerCase())).slice(i % 3, i % 3 + 3); const pos = i % 4; const o = [...wrong]; o.splice(pos, 0, v);
    out.push({ topic: 'Our values', q: 'Which of these is one of Wagwago Business Group\'s core values?', o, a: pos, why: `Our core values: ${vals.join(' · ')}.` }); });
  if (vals.length) { const n = vals.length; const o = [n - 1, n, n + 1, n + 2].map(String); out.push({ topic: 'Our values', q: 'How many core values does Wagwago Business Group have?', o, a: 1, why: `We have ${n} core values: ${vals.join(' · ')}.` }); }
  if (pil.length) { const n = pil.length; const o = [n - 1, n, n + 1, n + 2].map(String); out.push({ topic: 'Our pillars', q: 'How many strategic pillars does the Group strategy stand on?', o, a: 1, why: `Our pillars: ${pil.join(' · ')}.` }); }
  pil.forEach((p, i) => { const wrong = ['Reduce all investment', 'Close business units', 'Avoid new markets', 'Cut customer service'].slice(0, 3); const pos = (i + 2) % 4; const o = [...wrong]; o.splice(pos, 0, p);
    out.push({ topic: 'Our pillars', q: 'Which of these is one of our Group strategic pillars?', o, a: pos, why: `Our pillars: ${pil.join(' · ')}.` }); });
  if (st?.vision) { const o = ['To be the cheapest company in Ethiopia', st.vision, 'To stay the same size', 'To work only in Addis Ababa']; out.push({ topic: 'Our vision', q: 'What is the vision of Wagwago Business Group?', o, a: 1, why: 'Our vision tells us where we are going together.' }); }
  return interleave(out);
}

/** Lesson of the day + three questions of the day on the Today page.
 * Every answer is saved (who, which day, right or wrong). A person never gets a question they already answered;
 * an answered question shows its result for a few seconds and then leaves the board. */
export const DQ_PER_DAY = 3;
const qkey = (q: DQ) => `${q.topic}|${q.q}|${q.o[q.a]}`.slice(0, 500);
const ymdL = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
type Ans = { qkey: string; day: string; pick: number; correct: boolean; user_id?: string; position_id?: string | null; topic?: string | null; created_at?: string };
const LOCAL = 'dq-answers';
const readLocal = (): Ans[] => { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; } };
const ADMIN_ROLES = ['super_admin', 'group_strategy'];

export function LessonCard() {
  const { user, me, role } = useData();
  const now = useNow(); const l = lessonToday(now); const qs = useDailyQuestions(); const today = ymdL(now);
  const [mine, setMine] = useState<Ans[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [sel, setSel] = useState<Record<string, number>>({}); const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { let on = true;
    sb.from('quiz_answers').select('qkey,day,pick,correct').eq('user_id', user.id).then(({ data, error }) => { if (!on) return; if (error) { setOffline(true); setMine(readLocal()); } else setMine((data || []) as Ans[]); });
    return () => { on = false; }; }, [user.id]);

  // Today's three: questions I have not answered before today (when all are answered, the oldest come back)
  const all = mine || [];
  const before = new Map(all.filter(a => a.day < today).map(a => [a.qkey, a.day]));
  const dayN = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86400000);
  let pool = qs.filter(q => !before.has(qkey(q)));
  if (pool.length < DQ_PER_DAY) pool = [...pool, ...qs.filter(q => before.has(qkey(q))).sort((a, b) => String(before.get(qkey(a))).localeCompare(String(before.get(qkey(b)))))];
  const start = pool.length ? (((dayN * DQ_PER_DAY) % pool.length) + pool.length) % pool.length : 0;
  const todayQs = Array.from({ length: Math.min(DQ_PER_DAY, pool.length) }, (_, k) => pool[(start + k) % pool.length]);
  const ansToday = (q: DQ) => all.find(a => a.qkey === qkey(q) && a.day === today);
  // questions still to answer today; submitted ones leave the board
  // (never more than three a day, even if the question list changes during the day)
  const doneToday = all.filter(a => a.day === today).length;
  const show = todayQs.filter(q => !ansToday(q)).slice(0, Math.max(0, DQ_PER_DAY - doneToday));
  const chosen = show.filter(q => sel[qkey(q)] != null).length;

  // days in a row with at least one answer
  const days = new Set(all.map(a => a.day)); let streak = 0; const d = new Date(now); if (!days.has(today)) d.setDate(d.getDate() - 1);
  while (days.has(ymdL(d))) { streak++; d.setDate(d.getDate() - 1); }

  // my score: today and all time
  const todayAns = all.filter(a => a.day === today); const okToday = todayAns.filter(a => a.correct).length;
  const okAll = all.filter(a => a.correct).length; const pctAll = all.length ? Math.round(okAll * 100 / all.length) : 0;
  const byKey = new Map(qs.map(q => [qkey(q), q]));

  /** Save all of today's chosen answers at once; the score and the right answers show after submitting. */
  const submit = async () => {
    if (saving || chosen < show.length) return; setSaving(true); setErr(null);
    const rows: Ans[] = show.map(q => ({ qkey: qkey(q), day: today, pick: sel[qkey(q)], correct: sel[qkey(q)] === q.a, topic: q.topic }));
    const next = [...all.filter(a => !rows.some(r => r.qkey === a.qkey)), ...rows];
    if (offline) { try { localStorage.setItem(LOCAL, JSON.stringify(next)); } catch { /* storage not available */ } setMine(next); setSel({}); setSaving(false); return; }
    const { error } = await sb.from('quiz_answers').upsert(rows.map(r => ({ ...r, user_id: user.id, position_id: me?.id ?? null })), { onConflict: 'user_id,qkey' });
    if (error) setErr('Could not submit. Please try again.'); else { setMine(next); setSel({}); }
    setSaving(false);
  };

  return <section className="lsec"><h3>Learn with us · {DQ_PER_DAY} questions of the day</h3>
    <div className="lcard">
      <div className="row" style={{ gap: 10, alignItems: 'center', marginBottom: 6 }}><span style={{ fontSize: 26 }} aria-hidden>🧠</span>
        <b style={{ flex: 1 }}>{mine == null ? 'Loading…' : show.length ? `Choose your answers · ${chosen} of ${show.length}` : '✅ Submitted for today'}</b>
        {streak > 1 && <span className="mini">🔥 {streak} days in a row</span>}</div>
      {mine != null && show.map((q, k) => { const pick = sel[qkey(q)];
        return <div key={qkey(q)} style={{ borderTop: k ? '1px solid var(--line)' : undefined, paddingTop: k ? 12 : 4, marginTop: k ? 12 : 0 }}>
          <div className="mini" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 4 }}>Question {k + 1} · {q.topic}</div>
          <b style={{ fontSize: 16, display: 'block', marginBottom: 8 }}>{q.q}</b>
          <div style={{ display: 'grid', gap: 8 }} role="radiogroup">{q.o.map((t, i) => { const on = pick === i;
            return <button key={i} className="btn" role="radio" aria-checked={on} onClick={() => setSel(m => ({ ...m, [qkey(q)]: i }))} style={{ textAlign: 'left', justifyContent: 'flex-start', whiteSpace: 'normal', height: 'auto', padding: '8px 12px', ...(on ? { background: '#dcebee', borderColor: '#0f4c5c', color: '#0f4c5c', fontWeight: 700 } : {}) }}>{on ? '● ' : '○ '}{t}</button>; })}</div>
        </div>; })}
      {mine != null && show.length > 0 && <div className="row" style={{ gap: 10, alignItems: 'center', marginTop: 14 }}>
        <button className="btn pri" disabled={saving || chosen < show.length} onClick={submit}>{saving ? 'Submitting…' : 'Submit answers'}</button>
        <span className="mini" style={{ flex: 1 }}>{chosen < show.length ? `Answer all ${show.length} questions to submit.` : 'You can change your choices until you submit.'}</span></div>}
      {err && <p className="mini" style={{ color: '#b63a26', margin: '6px 0 0' }}>{err}</p>}
      {mine != null && show.length === 0 && todayAns.length > 0 && <div style={{ marginTop: 6 }}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 130, borderRadius: 10, padding: '8px 12px', background: okToday === todayAns.length ? '#dff2e8' : okToday ? '#fbefcc' : '#fbe1db', color: okToday === todayAns.length ? '#1d7f55' : okToday ? '#9a6a00' : '#b63a26' }}>
            <div className="mini" style={{ color: 'inherit', fontWeight: 700 }}>YOUR SCORE TODAY</div>
            <b style={{ fontSize: 22, fontFamily: 'IBM Plex Mono, monospace' }}>{okToday} / {todayAns.length}</b></div>
          <div style={{ flex: 1, minWidth: 130, borderRadius: 10, padding: '8px 12px', background: '#dcebee', color: '#0f4c5c' }}>
            <div className="mini" style={{ color: 'inherit', fontWeight: 700 }}>ALL TIME</div>
            <b style={{ fontSize: 22, fontFamily: 'IBM Plex Mono, monospace' }}>{okAll} / {all.length}</b> <span className="mini" style={{ color: 'inherit' }}>({pctAll}%)</span></div>
        </div>
        {todayAns.map(a => { const q = byKey.get(a.qkey); if (!q) return null;
          return <div key={a.qkey} style={{ borderTop: '1px solid var(--line)', marginTop: 10, paddingTop: 8 }}>
            <b style={{ display: 'block', marginBottom: 4 }}>{a.correct ? '✅' : '❌'} {q.q}</b>
            {!a.correct && <div className="mini">Your answer: {q.o[a.pick]}</div>}
            <div className="mini" style={{ color: '#1d7f55', fontWeight: 700 }}>Right answer: {q.o[q.a]}</div>
            <div className="mini">{q.why}</div></div>; })}
        <p style={{ margin: '10px 0 0' }}>Thank you. New questions come tomorrow — you never get the same question twice.</p></div>}
      {ADMIN_ROLES.includes(role) && offline && <p className="mini" style={{ color: '#b63a26', margin: '8px 0 0' }}>⚠ Answers are saved only on this device: the quiz_answers table is missing in the database (run migration 059), so “Who answered” can't show anyone yet.</p>}
      {ADMIN_ROLES.includes(role) && !offline && <QuizWho />}
      <div style={{ borderTop: '1px solid var(--line)', marginTop: 14, paddingTop: 10 }} className="row"><span aria-hidden style={{ fontSize: 20 }}>📘</span><span style={{ flex: 1 }}><b>{l.t}:</b> {l.b}</span></div>
      <div className="mini" style={{ marginTop: 6 }}>— Corporate Strategy Office</div>
    </div></section>;
}

/** Group Strategy and admins: who answered the daily questions on a given day. */
function QuizWho() {
  const { db } = useData(); const [open, setOpen] = useState(true); const [day, setDay] = useState(() => ymdL(new Date()));
  const [rows, setRows] = useState<Ans[] | null>(null);
  useEffect(() => { if (!open) return; let on = true; setRows(null);
    sb.from('quiz_answers').select('user_id,position_id,qkey,day,pick,correct,created_at').eq('day', day).then(({ data }) => { if (on) setRows((data || []) as Ans[]); });
    return () => { on = false; }; }, [open, day]);
  if (!db) return null;
  const people = (db.positions_all || db.positions).filter(p => p.user_id);
  const who = (uid: string, pid?: string | null) => { const p = (pid && people.find(x => x.id === pid)) || people.find(x => x.user_id === uid);
    const org = p ? db.org_units.find(o => o.id === p.org_unit_id)?.name : ''; return { name: p?.holder_name || p?.title || 'Unknown person', org: org || '' }; };
  const by = new Map<string, Ans[]>(); (rows || []).forEach(r => { const k = r.user_id || ''; (by.get(k) || by.set(k, []).get(k)!).push(r); });
  const list = [...by.entries()].map(([uid, a]) => ({ uid, ...who(uid, a[0]?.position_id), n: a.length, ok: a.filter(x => x.correct).length, at: a.map(x => x.created_at || '').sort()[0] })).sort((a, b) => b.ok - a.ok || a.name.localeCompare(b.name));
  const notYet = [...new Map(people.filter(p => p.status !== 'Archived' && !by.has(p.user_id)).map(p => [p.user_id, p])).values()];
  return <div style={{ borderTop: '1px solid var(--line)', marginTop: 14, paddingTop: 10 }}>
    <button className="btn sm" onClick={() => setOpen(o => !o)}>👥 Who answered {open ? '▲' : '▼'}</button>
    {open && <div style={{ marginTop: 8 }}>
      <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 6 }}><input type="date" value={day} max={ymdL(new Date())} onChange={e => e.target.value && setDay(e.target.value)} />
        <span className="mini">{rows == null ? 'Loading…' : `${list.length} answered · ${notYet.length} not yet`}</span></div>
      {rows != null && list.length === 0 && <p className="mini" style={{ margin: 0 }}>Nobody has answered on this day yet.</p>}
      {list.map(p => <div key={p.uid} className="row" style={{ gap: 8, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
        <span style={{ flex: 1 }}><b>{p.name}</b>{p.org && <span className="mini"> · {p.org}</span>}</span>
        {p.at && <span className="mini" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>{new Date(p.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
        <span className="mini" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>{p.ok} of {p.n} correct</span></div>)}
      {rows != null && notYet.length > 0 && <details style={{ marginTop: 6 }}><summary className="mini">Not answered yet ({notYet.length})</summary>
        <p className="mini" style={{ margin: '4px 0 0' }}>{notYet.map(p => p.holder_name || p.title).join(' · ')}</p></details>}
    </div>}
  </div>;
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
