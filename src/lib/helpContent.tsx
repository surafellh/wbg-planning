import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

/** Plain-language help for people who are new to the app. Written as questions a first-time user would ask. */

export type Guide = { title: string; body: ReactNode };

const L = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to}>{children}</Link>;

/** Shown on every page. */
export const GENERAL_GUIDES: Guide[] = [
  {
    title: 'The three areas: Work, Insights, Studio',
    body: <>
      <p>The three tabs at the top of the left menu are three different rooms. Most “I can’t find it” moments come from looking in the wrong room.</p>
      <ul>
        <li><b>Work</b> — your own daily work. Record what you achieved, see what is waiting for you, check your own score. If you are asking “what do I have to do?”, look here.</li>
        <li><b>Insights</b> — look and read only. Scores, maps, reports and trends for your organisation and the Group. You cannot change anything here, so if you want to <i>change</i> a number, you are in the wrong room.</li>
        <li><b>Studio</b> — where plans are set up and changed: objectives, targets, activity plans, scorecards, people and access. If you are asking “where do I set or fix this?”, look here.</li>
      </ul>
      <p>You may not see all three tabs. What you see depends on your role. That is normal, it is not a fault. If you need something you cannot see, ask Corporate Planning.</p>
      <p>Weekly tasks are not entered in this app. They are entered in the <b>Weekly tracker</b> (the “Weekly tracker” link at the top of the left menu).</p>
    </>,
  },
  {
    title: 'I want to… where do I go?',
    body: <>
      <ul>
        <li><b>Record what I achieved</b> — Work › <L to="/record">Record</L> (weekly tasks: the Weekly tracker).</li>
        <li><b>See what is waiting for me</b> (approvals, messages) — Work › <L to="/inbox">Inbox</L>.</li>
        <li><b>See my own score</b> — Work › <L to="/me">My performance</L>.</li>
        <li><b>See how my work connects to the strategy</b> — Work › <L to="/cascade">Cascade</L>.</li>
        <li><b>See planned vs achieved for the annual activities</b> — Work › <L to="/activities">Activities</L>.</li>
        <li><b>See how my unit or department is doing</b> — Insights › <L to="/insights/overview">Overview</L> or Performance › <L to="/insights/performance">Organisation</L>.</li>
        <li><b>See how each person is doing</b> — Insights › Performance › <L to="/insights/people">People</L>.</li>
        <li><b>Get a report to print or send</b> — Insights › <L to="/insights/reports">Reports</L>, then Print / PDF at the top right.</li>
        <li><b>See the vision, pillars and goals</b> — Work › <L to="/strategy">Strategy</L>.</li>
        <li><b>Add or change an objective or key result</b> — Studio › Start here › <L to="/studio/okr">Objective planner</L>.</li>
        <li><b>Change a target</b> — Studio › More planning › <L to="/studio/targets">Targets &amp; progress</L>.</li>
        <li><b>Plan the monthly activities</b> — Studio › Start here › <L to="/studio/activities">Activity plan</L>.</li>
        <li><b>Copy my unit’s plan from Demo to Live</b> — Studio › Start here › <L to="/studio/load-unit">Load my unit</L>.</li>
        <li><b>Connect weekly tracker tasks to activities</b> — Studio › Start here › <L to="/studio/tracker-links">Tracker links</L>.</li>
        <li><b>Agree what a person is measured on</b> — Studio › Performance › <L to="/studio/scorecards">Scorecards</L>.</li>
        <li><b>Give someone access, or help them sign in</b> — Studio › System › <L to="/studio/people">People &amp; access</L> (admins only).</li>
        <li><b>Undo a mistake or see who changed what</b> — Studio › System › <L to="/studio/audit">Changes &amp; undo</L> (Group Strategy sees every unit; unit heads and planning heads see their own unit).</li>
        <li><b>Change my name or password</b> — <L to="/profile">My profile</L> (click your name at the bottom of the left menu).</li>
      </ul>
      <p className="note">If a link takes you back to Today, you do not have access to that page.</p>
    </>,
  },
  {
    title: 'Demo or Live: which one am I in?',
    body: <>
      <p><b>Live</b> is the real thing. What you enter in Live counts.</p>
      <p><b>Demo</b> is a practice copy. A yellow banner at the top says “Demo”. Nothing you enter there is real and it does not reach Live.</p>
      <p>Switch with the <b>Go to Live</b> / <b>Back to Live</b> button (banner, or bottom of the left menu). If you entered real work and cannot find it later, check which one you were in.</p>
    </>,
  },
  {
    title: 'Words you will see',
    body: <>
      <ul>
        <li><b>Pillar</b> — one of the seven big themes of the Group strategy.</li>
        <li><b>Strategic goal</b> — something we want to achieve under a pillar.</li>
        <li><b>Objective</b> — what a unit, department, division or person will achieve this year, in words.</li>
        <li><b>Key result</b> — the number that shows whether the objective is achieved. It has a target and an actual.</li>
        <li><b>Activity</b> — a task from the annual operating plan (the ERP), planned month by month.</li>
        <li><b>Deliverable</b> — a clear output due in a month, with an owner, that moves a key result.</li>
        <li><b>Weekly task</b> — what you do this week, entered in the Weekly tracker.</li>
        <li><b>Target / Actual</b> — target is what we planned; actual is what really happened.</li>
        <li><b>Score or ring</b> — how close we are to the target, as a percentage. 100% means fully achieved.</li>
        <li><b>On track / Behind / Off track</b> — whether progress matches how much of the period has passed.</li>
        <li><b>Draft / Submitted / Approved</b> — where something is in the approval steps. Submitted means it is waiting for your manager.</li>
        <li><b>Evidence</b> — a file or note that proves the work was done.</li>
        <li><b>Check-in</b> — a short update on a key result, with your confidence.</li>
        <li><b>Scorecard</b> — the agreement of what a person is measured on for a quarter.</li>
        <li><b>Position</b> — a job seat. Your access follows your position, not you personally. When someone moves, the position stays.</li>
        <li><b>Unit, department, division</b> — levels of the organisation, from large to small.</li>
        <li><b>Rescope</b> — changing an approved plan with a record of before and after.</li>
      </ul>
    </>,
  },
  {
    title: 'Common worries',
    body: <>
      <ul>
        <li><b>I typed something. Is it saved?</b> — Most tables show a dark bar at the bottom with <b>Save</b> and <b>Discard</b> when you have changed something. Press Save. Leaving the page without it loses the change.</li>
        <li><b>A number shows “—” or 0.</b> — “—” means there is nothing to show yet (no target, or nothing recorded). 0 means a real zero was recorded.</li>
        <li><b>I cannot edit something.</b> — You may not have permission, or it is waiting for approval. Ask its owner or Corporate Planning.</li>
        <li><b>I made a mistake.</b> — Fix it and save again. For bigger mistakes ask an admin to use Audit log &amp; undo.</li>
        <li><b>The page looks empty.</b> — Check the unit, period (month, quarter) and Demo/Live selectors at the top. The wrong one shows nothing.</li>
        <li><b>Is this used for pay or appraisal?</b> — Results are shown out of 100%. The behavioural rating is 30 points next to the 70 from objectives. Ask your manager or HR how it is used.</li>
      </ul>
    </>,
  },
  {
    title: 'Signing in and passwords',
    body: <>
      <p>Use your company email. First time here: choose <b>Create account</b> on the sign-in page. Passwords from the Weekly tracker do not carry over.</p>
      <p><b>Forgot your password?</b> Use <b>Forgot password</b> on the sign-in page and open the link in the email (also look in spam). If nothing arrives within a few minutes, ask Corporate Planning for a temporary password. You will be asked to choose your own after signing in.</p>
      <p>Change your name or password any time in <L to="/profile">My profile</L>.</p>
    </>,
  },
  { title: 'Still stuck?', body: <p>Tell Corporate Planning which page you were on and what you saw on the screen. A screenshot helps.</p> },
];

type QA = [string, string][];

/** Questions a new user may ask on a given page. The longest matching address prefix wins. */
export const PAGE_QA: Record<string, { name: string; qa: QA }> = {
  '/today': { name: 'Today', qa: [
    ['What is this page?', 'Your starting page. It shows what needs you now (approvals, updates), your score and a short picture of how your unit is doing.'],
    ['Where do I enter my weekly work?', 'In the Weekly tracker, not here. Use the “Weekly tracker” link at the top of the left menu.'],
    ['What do the cards mean?', 'Each card is one number: your score, key results on pace, this month’s deliverables. Click a card to open the page behind it.'],
    ['Why does it say Demo?', 'You are in the practice copy. Press Go to Live in the yellow bar to see the real data.'],
    ['I see “Start here”. What do I do?', 'It means your unit is not loaded into Live yet. A unit head presses Studio › Load my unit once. Others wait for that.'],
  ] },
  '/strategy': { name: 'Strategy', qa: [
    ['What is this page?', 'The strategic plan: vision, mission, values, pillars and goals of the Group, and the plan of your own unit. Everyone can read it.'],
    ['Which goals does my unit work on?', 'Goals marked “we serve this”. Switch to the unit plan at the top to see your unit’s own goals.'],
    ['How does my work connect to it?', 'Open Work › Cascade.'],
  ] },
  '/cascade': { name: 'Cascade', qa: [
    ['Why three views?', 'They show the same objectives along different lines. By strategy: from goal to objective. By department: from unit to department to division. By person: from a head to the people who report to them.'],
    ['What do the rings and percentages mean?', 'How close that item is to its target for the period you picked (Month / Quarter / Half / Year). 100% is fully achieved.'],
    ['Why do some levels show ▲ and “Results not shown”?', 'They are above you. You see what they aim for, so you know what your work adds to; their results are shown to them and the heads above.'],
    ['Who sees my results?', 'You, the heads above you, the people who plan for your unit, Group Strategy, top management and HR (in the HR view). Your colleagues do not.'],
    ['What is “My part”?', 'Only the line you belong to. Whole unit shows every department in your unit.'],
    ['Can I change anything here?', 'No, it is for reading. To change an objective go to Studio › Objective planner.'],
  ] },
  '/record': { name: 'Record', qa: [
    ['What do I record here?', 'What really happened: progress on your activities, deliverables you finished, and key results that are updated by hand.'],
    ['What is the difference between Plan and Record?', 'Plan is what you intend to do. Record is what you did. Record is for updating after the work.'],
    ['I finished a deliverable. What now?', 'Mark it done and add evidence (a file or note). Your manager then accepts it or returns it with a comment.'],
    ['Is there a deadline?', 'Yes, weekly updates have a weekly cut-off. Update before it, so your work is counted for that week.'],
    ['Why do I not see financial actuals?', 'Only Finance and planners enter revenue, cost and cash. For everyone else those tabs are hidden.'],
  ] },
  '/activities': { name: 'Activities', qa: [
    ['How do I add an activity?', 'Press + Activity. Write what you will do, how much each month, and pick the key result it serves. Everyone can add to their own plan.'],
    ['When is a month counted?', 'As soon as it ends and you record its result. If you record nothing it counts as zero nine days after the month ends. The month still running never lowers your score.'],
    ['What are activities?', 'Tasks from the annual operating plan, each planned month by month. They come from the ERP.'],
    ['What do planned and achieved mean?', 'Planned is the target for the month. Achieved is what was recorded. The percentage compares them.'],
    ['Where do I record achievement?', 'The ERP stays the place where activity actuals are entered. This page shows them; weekly tracker tasks appear underneath as supporting evidence.'],
    ['Why is an activity not showing?', 'It may belong to another owner, another unit, or it is not loaded in Live yet. Check the month and unit selectors.'],
  ] },
  '/inbox': { name: 'Inbox', qa: [
    ['What is waiting here?', 'Things that need you: objectives or deliverables from your team to approve, weekly reviews to answer, and messages.'],
    ['How do I approve something?', 'Open the item, read it, then press Approve, or Return with a short reason so the person can fix it.'],
    ['I am not a manager. Why is it empty?', 'The approval queue is for people who lead a team. You will still get messages here.'],
    ['What does the red number on Inbox mean?', 'How many items are waiting for you.'],
  ] },
  '/evaluations': { name: 'Evaluations', qa: [
    ['What is this?', 'Behavioural (360-degree) ratings you were asked to give about colleagues, twice a year.'],
    ['Do people see who rated them?', 'The ratings feed the person’s behavioural score. Ask Corporate Planning how names are shown to the person.'],
    ['Why is it empty?', 'No rating round is open for you right now.'],
  ] },
  '/ontime': { name: 'On-time tasks', qa: [
    ['What counts as an on-time task?', 'Recurring work with a deadline, such as a monthly report. Doing it by the deadline is counted automatically.'],
    ['How do I mark one done?', 'Open it and mark it done before the deadline.'],
    ['What happens if I am late?', 'It may be counted as late for that period. Complete it anyway and tell your manager why.'],
  ] },
  '/me': { name: 'My performance', qa: [
    ['How is my result calculated?', 'From your activities: achieved ÷ planned each month, averaged up to key results and objectives. Leaders also carry a share of the organisation they lead. The page shows every step: open a key result to see the months.'],
    ['Why are some key results not counted?', 'They have nothing planned, are not due yet, or have no target and no activities. They are left out, not scored zero.'],
    ['I changed department. What happens?', 'What you did before stays yours and stays with the old department. A period that covers both adds the parts up by months.'],
    ['What are the bands (like “Exceeds”)?', 'The label for your percentage. The minimum for each band is set in Configuration.'],
    ['Why is my result empty?', 'Nothing is recorded yet for this period, or no scorecard was agreed. Check the period at the top.'],
    ['Does the result go to HR?', 'Results are shown out of 100% and sent to HR on the HR scale set in Configuration.'],
  ] },
  '/profile': { name: 'My profile', qa: [
    ['Can I change my email or role?', 'No. Corporate Planning sets your email and role in People & access.'],
    ['My position title is wrong.', 'Edit it under “Position title” and press Save title. Your role, organisation and email can only be changed by Corporate Planning.'],
    ['I want a new password.', 'Type it twice under “Change password” and press the button. Use at least 6 characters.'],
    ['My name looks wrong.', 'Change it under Display name and save.'],
  ] },
  '/insights/me': { name: 'My insights', qa: [
    ['What is this?', 'A read-only summary of how your organisation, your team and you are doing.'],
    ['Where do I change something I see here?', 'You cannot here. Go to Work › Record (to update results) or ask your head to change plans in Studio.'],
  ] },
  '/insights/overview': { name: 'Overview', qa: [
    ['What does this show?', 'The big picture for a unit or for all units: OKR score, key results on pace, work and money against plan.'],
    ['How do I see a different unit?', 'Only planning, HR and finance look across units. Switch at the top of the page to Planning view, HR view or Finance view; a unit selector then appears on the page.'],
    ['How do I see a different period?', 'Pick Month / Quarter / Half / Year at the top right.'],
    ['Can I click a number?', 'Yes. Most cards open the page with the detail behind them.'],
  ] },
  '/insights/kr-followup': { name: 'Key result follow-up', qa: [
    ['Why use this page?', 'To check if the work behind a result is moving: each key result with its deliverables and weekly activities.'],
    ['A key result is red but work looks busy. Why?', 'The work may not be linked to the key result, or the actual has not been recorded. Ask the owner to check Record.'],
  ] },
  '/insights/performance': { name: 'Organisation performance', qa: [
    ['What is this?', 'Scores for the unit and each department and division. Click one to see its objectives, people and trend.'],
    ['Is this a person’s score?', 'No, it is the organisation’s score. People are under Insights › Performance › People.'],
  ] },
  '/insights/people': { name: 'People performance', qa: [
    ['What is this?', 'Each person’s result for the period. Click a person to see how it is made.'],
    ['Why is someone missing?', 'They may have no position linked in this unit, or they have left (leavers are archived, not deleted).'],
    ['Is this final for appraisal?', 'It is the app’s calculation. Managers decide how it is used.'],
  ] },
  '/insights/reports': { name: 'Reports', qa: [
    ['How do I get a report?', 'Pick the tab, then the unit and period, then press Print / PDF at the top right.'],
    ['Why do the numbers differ from the ERP?', 'The app scores key results from the activities and deliverables linked to them, which can differ from the ERP’s own totals.'],
  ] },
  '/insights/group': { name: 'Unit contribution', qa: [
    ['What is the Group view?', 'The Group strategy: each pillar, its goals, which units serve each goal and how much each contributes.'],
  ] },
  '/insights/projects': { name: 'Projects', qa: [
    ['What is this?', 'Capital, business and digital projects: status, and whether they are on time and on budget.'],
    ['Who updates a project?', 'The PMO, in Studio › Project portfolio.'],
  ] },
  '/studio/monitor': { name: 'Process monitor', qa: [
    ['What is this?', 'A control room: where each unit is in the planning cycle and how much the system is being used.'],
    ['What should I do with it?', 'Look for units that are behind (not loaded, not submitted) and follow up with them.'],
  ] },
  '/studio/load-unit': { name: 'Load my unit', qa: [
    ['What does the button do?', 'It copies your unit’s strategy links, objectives, key results, targets and activity plan from Demo into Live, so Live matches Demo.'],
    ['Do I need to upload a file?', 'No. The file upload is under “Advanced” and is for admins only.'],
    ['What if I press it twice?', 'Nothing is duplicated. A second press only adds anything that is missing.'],
    ['Does it copy the departments below me?', 'Only if you tick “include departments below”.'],
    ['It says I cannot load.', 'Only the unit head or planning head of that unit, and Group admins, can load a unit.'],
  ] },
  '/studio/okr': { name: 'Objective planner', qa: [
    ['What is an objective here?', 'A statement of what the unit or department will achieve this year, with key results that measure it.'],
    ['How do I add a key result?', 'Open the objective, then add a key result with its target, direction (higher or lower is better) and how progress is calculated.'],
    ['What do weights mean?', 'How much each objective or key result counts in the score above it. The weights under one parent should add up to 100%.'],
    ['Why does Owner say “Vacant”?', 'The position that owns it has no holder at the moment. Assign it to the acting person in People & access.'],
    ['What does Submit do?', 'It sends the objective to your manager for approval. Draft → Submitted → Approved.'],
  ] },
  '/studio/activities': { name: 'Activity plan', qa: [
    ['What is this?', 'The operating-plan activities that deliver each key result, with what is planned for each month.'],
    ['I am a team member. What can I do here?', 'Add and edit your own activities, and your own objectives while they are still a draft. You only see and change your own; your unit head and department head plan the rest.'],
    ['How do I change my plan during the year?', 'Open the activity and choose the reason, the quarter it starts from and the new months. Your manager approves it; until then the old plan counts. Past months do not change.'],
    ['Can I plan in Excel?', 'Yes. Excel template gives you a file with the key results already in it, to pick from a list. Fill it in, upload it, check the rows and add them. Planners can download one for everyone who has key results but no activities.'],
    ['Where does the achievement come from?', 'From the ERP, recorded in Work › Activities.'],
    ['An activity has no owner or key result.', 'That is how it is in the ERP. Assign an owner or link a key result here.'],
  ] },
  '/studio/tracker-links': { name: 'Tracker links', qa: [
    ['What is this for?', 'To connect weekly tracker tasks to the ERP activity they deliver, as supporting evidence.'],
    ['What does “Confirm ≥ 50%” do?', 'It accepts all suggested matches that are at least 50% similar in wording. Check the rest by hand.'],
    ['Do tasks replace the ERP actual?', 'No. The ERP monthly actual still measures the activity.'],
  ] },
  '/studio/strategy': { name: 'Strategy builder', qa: [
    ['Who edits this?', 'Group Strategy for the Group; each unit for its own strategy under the Group goals.'],
    ['I changed a pillar name. What else changes?', 'Everywhere that pillar is shown, since the objectives below stay linked to it.'],
  ] },
  '/studio/pillars': { name: 'Pillar contribution', qa: [
    ['What is this?', 'Each unit against all seven Group pillars: its focus, size and any fixed share. Each pillar column adds to 100%.'],
    ['Why does a column not add to 100%?', 'Change one unit’s share and adjust another so the pillar total is 100%.'],
  ] },
  '/studio/targets': { name: 'Targets & progress', qa: [
    ['How do I change a target?', 'Click the number in the quarter or month column, type the new target and save.'],
    ['What is the difference between quarter and month targets?', 'A quarter target is for the three months together. Month targets break it down. How months combine (add up, average, latest) is set with the key result.'],
  ] },
  '/studio/revenue': { name: 'Revenue plan', qa: [
    ['How is revenue planned?', 'Product-based units plan quantity × price per month. Project-based units plan contract values and billing milestones.'],
    ['Where are actuals?', 'Finance records actual revenue in Work › Record.'],
  ] },
  '/studio/budget': { name: 'Budget', qa: [
    ['What is in the budget?', 'Cost of sales, operating expenses, capital spending and projects, against actual.'],
    ['I need to change an approved budget.', 'Use Rescope & change requests, so the change is recorded and approved.'],
  ] },
  '/studio/resources': { name: 'Resources & payments', qa: [
    ['What is this?', 'Which planned spending the quarter’s money covers, in which order, and what is pushed to a later month.'],
    ['What is the “waterline”?', 'The line below which planned items cannot be paid because the money runs out.'],
  ] },
  '/studio/rescope': { name: 'Rescope', qa: [
    ['When do I rescope?', 'When an approved plan has to change. You propose new figures next to the approved ones; Group Strategy approves before anything changes.'],
    ['Does my proposal change the plan at once?', 'No. Only after approval.'],
  ] },
  '/studio/calendar': { name: 'Planning calendar', qa: [
    ['What is this?', 'When each plan is made, by whom, and where it stands.'],
  ] },
  '/okrs': { name: 'My OKRs', qa: [
    ['What is this?', 'All your objectives, with the key results under each and the activities under each key result, in one list. Click a key result for its detail.'],
    ['Can I see my team\'s?', 'Heads and chiefs: pick a person in the list to see only theirs, or choose Everyone. Group Strategy: choose the unit at the top first.'],
    ['Where do the bars come from?', 'Progress for the period you choose (month, quarter, half, year). Activities show actual against plan.'],
  ] },
  '/studio/scorecards': { name: 'Scorecards', qa: [
    ['What is a scorecard?', 'The quarter agreement of what a person will be measured on.'],
    ['Who does what?', 'The manager proposes, the person discusses and agrees. The status shows where it is, for example Discuss while the person is still talking it over.'],
  ] },
  '/studio/behaviour': { name: 'Behavioural evaluation', qa: [
    ['What is it?', 'A 360-degree behavioural rating done twice a year. It counts for 30 points next to the 70 from objectives.'],
    ['Can I edit the forms?', 'Only admins can edit the three forms.'],
  ] },
  '/studio/projects': { name: 'Project portfolio', qa: [
    ['Who maintains this?', 'The PMO. Everyone else reads it in Insights › Projects.'],
  ] },
  '/studio/replan': { name: 'ERP OKR replan', qa: [
    ['Why is this here?', 'Personal OKRs from the ERP were kept as deliverables under their department objectives so no work was lost. Heads now replan them properly.'],
  ] },
  '/studio/framework': { name: 'Configuration', qa: [
    ['What is this?', 'The rules of the system: scoring, status thresholds, the cycle, approvals, notifications and optional modules.'],
    ['Is it safe to change?', 'Changes apply to everyone at once. Ask Group Strategy before changing scoring rules.'],
  ] },
  '/studio/people': { name: 'People & access', qa: [
    ['How do I give someone access?', 'Put their work email on their position. When they sign in with that email, they are linked automatically.'],
    ['Someone cannot sign in.', 'Planning uses the weekly tracker login. If they get into the tracker, press Switch to Planning there. If they are new, they appear under Structure & people → Place people.'],
    ['Someone left or moved.', 'Archive a leaver (their work leaves lists and scores) or change the holder and email on the position. Plan and history stay with the position.'],
    ['What is “waiting” next to a sign-in?', 'The position has an email but nobody has signed in with it yet.'],
  ] },
  '/studio/import': { name: 'Data import', qa: [
    ['When do I use it?', 'To load or refresh data from a prepared ERP export file. Chiefs do not use this; they use Load my unit.'],
  ] },
  '/studio/backup': { name: 'Backup & restore', qa: [
    ['What does it do?', 'Downloads everything as one file, and can put it back if something goes wrong.'],
    ['Is restoring safe?', 'It replaces current data. Take a fresh backup first and ask the admin if unsure.'],
  ] },
  '/studio/team': { name: 'Structure & people', qa: [
    ['How do I bring someone in?', 'Open their department in the diagram, press + Person, and write name, title, role and work email. They get the seat when they sign in with that email.'],
    ['How do I move a department?', 'Drag its box onto the one it should sit under. People, objectives and results move with it.'],
    ['How do I change who someone reports to?', 'Choose Reporting lines and drag the person onto the new manager.'],
    ['What can I do here?', 'See the people in your department (or unit) and change which department each one sits in.'],
    ['Someone took over planning from the unit head. How do they edit everyone\'s activities?', 'Unit head, planning head or Group Strategy: press Give in the "Edits the whole unit\'s plan" column. They can then add and edit every activity, objective and key result in the unit, including ones the head entered, and record progress for everyone. Press again to remove it.'],
    ['Why can I not move someone?', 'You cannot move yourself, or people at your own level or above. Ask your unit head or Group Strategy.'],
    ['Can I change a role or email?', 'No. Corporate Planning does that in People & access.'],
  ] },
  '/studio/audit': { name: 'Changes & undo', qa: [
    ['What is it?', 'A record of changes: who, when, what. Unit heads and planning heads see their own unit; Group Strategy sees every unit.'],
    ['How do I undo?', 'Find the change and press Undo. Redo puts it back.'],
    ['Why is there no Undo on a change to who holds a position?', 'Access is never changed from here. Use People & access.'],
  ] },
};

export function pickQA(pathname: string) {
  const keys = Object.keys(PAGE_QA).filter(k => pathname === k || pathname.startsWith(k + '/')).sort((a, b) => b.length - a.length);
  return keys.length ? PAGE_QA[keys[0]] : null;
}
