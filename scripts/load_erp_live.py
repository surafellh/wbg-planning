"""Load the ERP OKR + Operating Plan export (FY2026/27) into the planning app's Live space.

Usage: python3 load_erp_live.py <export.xlsx> <db_snapshot.json> <out_dir>
  db_snapshot.json = {"orgs": [...], "pos": [...], "known": [...]} taken from the planning database.

Writes SQL files (out_dir/NN_*.sql) that are idempotent: ids are uuid5 of the ERP ids, so a newer export
re-run updates the same rows. Owner of an activity = the person named in the operating plan (responsible_person),
otherwise the owner of the key result it is linked to. Each ERP employee gets a position; the position's email
(when known) is what links the person to their OKRs at sign-in.
"""
import json, math, re, sys, uuid
from collections import defaultdict
import pandas as pd

XLSX, SNAP, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
NS = uuid.UUID('6f1c1d2e-8a51-4c0e-9a57-7d2b1e0c0a11')
uid = lambda *p: str(uuid.uuid5(NS, '|'.join(str(x) for x in p)))
FY = '2026/27'

def clean(s):
    if s is None or (isinstance(s, float) and math.isnan(s)): return None
    s = re.sub(r'\s+', ' ', str(s)).strip()
    return s or None
def num(v):
    try:
        f = float(v); return None if math.isnan(f) else f
    except Exception: return None
def key(s):  # comparable name
    s = clean(s)
    if not s: return None
    s = re.sub(r'\s*-\s*(wagwago trading plc|niyat consultancy plc|wanza logistics plc|trucksload.*|geez.*)$', '', s, flags=re.I)
    s = re.sub(r'[^a-z ]', ' ', s.lower().replace('g/', 'g ').replace('w/', 'w '))
    return re.sub(r'\s+', ' ', s).strip()

snap = json.load(open(SNAP))
X = pd.read_excel(XLSX, sheet_name=None, dtype=str)
O, K, P, A, PA = X['OKRs'], X['Key Results'], X['AOP Plans'], X['Activities'], X['Plan vs Actual']

# ---------------- organisation ----------------
orgs = {o['id']: o for o in snap['orgs']}
unit_by_name = {o['name']: o['id'] for o in snap['orgs'] if o['kind'] == 'unit'}
children = defaultdict(list)
for o in snap['orgs']:
    if o['parent_id']: children[o['parent_id']].append(o)
new_orgs = []

COMPANY_UNIT = {'NIYAT': 'Niyat Consultancy', 'Wanza': 'Wanza Logistics PLC', 'Trucksload': 'Trucksload Logistics Solutions PLC', 'Geez': 'Geez ED Tech'}
TRADING = [  # (path prefix after normalising, unit name)
    ('ceo office / coo- manufacturing sector', 'Wagwago Electric'), ('ceo office / engineering & manufacturing', 'Wagwago Electric'),
    ('courier operation', 'Wagwago Electric'), ('ceo office / chief technology officer', 'Group Technology Office'),
    ('ceo office / chief internal audit', 'Group IA & BA'), ('ceo office / corporate supply chain office', 'Corporate Supply Chain'),
    ('ceo office / corporate marketing office', 'Group Marketing Function'), ('ceo office / finance', 'Group Finance Function'),
    ('ceo office / hr and general service', 'HR and General Service'), ('ceo office / pmo', 'PMO'),
    ('ceo office / planning', 'Group Strategy Office'), ('ceo office / research & development', 'Group Research & Development'),
    ('ceo / deputy general manager', 'Niyat Consultancy'), ('ceo / marketing', 'Group Marketing Function'),
]
ROOTS = ['ceo office / coo- manufacturing sector', 'ceo office / engineering & manufacturing', 'ceo office / chief technology officer',
         'ceo office / chief internal audit & business assurance.', 'ceo office / corporate supply chain office', 'ceo office / corporate marketing office',
         'ceo office / finance', 'ceo office / hr and general service', 'ceo office / pmo', 'ceo office / planning', 'ceo office / research & development',
         'ceo / deputy general manager', 'ceo office', 'ceo', 'gm office', 'gm']
ALIAS = {'finanace': 'finance', 'it infrastractuer': 'it infrastructure', 'account managment': 'account management', 'finance -e': 'finance',
         'design & engineering-e': 'design & engineering', 'dpmo': 'digital pmo', 'financial planning and analysts': 'fp&a', 'it director': 'it director',
         'finance and admn.': 'finance', 'finance and admin': 'finance & admin', 'operation': 'operations management', 'it& systems': 'it&systems',
         'marketing': 'marketing', 'gm/ it': 'it', 'it and regional manager': 'it', '2d animation department': '2d/3d',
         'business development dep’t': 'business development', 'learning & development program': 'learning & development', 'vts director': 'vts',
         'human resources / administration': 'administration', 'procurement': 'local purchase', 'strategic planning': 'strategy'}

def norm_path(p):
    p = (clean(p) or '').lower()
    p = re.sub(r'\s*/\s*', ' / ', p); p = re.sub(r'\s+', ' ', p).replace('gceo office', 'ceo office').strip(' /')
    p = re.sub(r'\s+true$', '', p)
    return p

def nm(s): return re.sub(r'[^a-z0-9&]', '', re.sub(r'\band\b', '&', s.lower()))

def child(parent_id, name, kind):
    want = nm(ALIAS.get(name, name))
    for c in children[parent_id]:
        if nm(c['name']) == want or nm(c.get('erp_name') or '').endswith(want): return c['id']
    def desc(pid):
        for c in children[pid]:
            yield c; yield from desc(c['id'])
    for c in desc(orgs[parent_id]['unit_id'] or parent_id):
        if nm(c['name']) == want: return c['id']
    for c in children[parent_id]:
        if want and (want in nm(c['name']) or nm(c['name']) in want) and min(len(want), len(nm(c['name']))) >= 4: return c['id']
    nid = uid('org-erp', parent_id, want)
    pretty = ' '.join(w if w.isupper() else w.capitalize() for w in ALIAS.get(name, name).split())
    o = dict(id=nid, name=pretty, kind=kind, unit_id=orgs[parent_id]['unit_id'] or parent_id, parent_id=parent_id, erp_name=name)
    orgs[nid] = o; children[parent_id].append(o); new_orgs.append(o)
    return nid

def place(company, dept):
    company = company or ''; p = norm_path(dept)
    unit = next((u for c, u in COMPANY_UNIT.items() if company.startswith(c)), None)
    if not unit:
        unit = {'ceo office': 'Lead Executive Assistance (LEA)', 'gm office': 'Trucksload Logistics Solutions PLC'}.get(p) or next((u for pre, u in TRADING if p.startswith(pre)), 'Group Strategy Office')
    uid_ = unit_by_name[unit]
    root = next((r for r in ROOTS if p == r or p.startswith(r + ' / ')), None)
    rest = [re.sub(r'\s*\(\d+\)$', '', x).strip() for x in (p[len(root):] if root else p).split(' / ') if x.strip()]
    rest = [x for x in rest if x not in ('wagwago electric', 'gm', 'gm office', 'head', 'general manager', 'marketing') or (x == 'marketing' and unit != 'Group Marketing Function')]
    if unit == 'Geez ED Tech' and rest[:2] == ['it and regional manager', '2d animation department']: rest = ['2d animation department']
    if unit == 'Niyat Consultancy' and p.startswith('ceo / deputy general manager'): pass
    if unit == 'Trucksload Logistics Solutions PLC' and rest and rest[0] == 'commercial & account management':
        rest = ['marketing & sales'] + rest[1:2]
    if unit == 'HR and General Service' and rest[:2] == ['human resources', 'administration']: rest = ['human resources', 'administration']
    oid = uid_
    for i, seg in enumerate(rest[:2]):
        oid = child(oid, seg, 'department' if i == 0 else 'division')
    return uid_, oid

# ---------------- people ----------------
pos = snap['pos']; pos_by_key = defaultdict(list)
for p_ in pos:
    for n in {key(p_['erp']), key(p_['name'])} - {None}: pos_by_key[n].append(p_)
emails = {}
for k_ in snap['known']:
    if k_.get('full_name'): emails.setdefault(key(k_['full_name']), set()).add(k_['email'].lower())
new_pos, pos_email = [], {}

def find_pos(name, unit_id):
    k_ = key(name)
    if not k_: return None
    cand = pos_by_key.get(k_) or []
    if not cand:  # first + second name match
        t = k_.split()[:2]
        cand = [p_ for kk, ps in pos_by_key.items() if kk.split()[:2] == t and len(t) == 2 for p_ in ps]
    if not cand and k_.endswith('t'):  # ERP stray trailing letter
        cand = pos_by_key.get(k_[:-1]) or []
    if len(cand) > 1: cand = [c for c in cand if c['unit'] == unit_id] or cand
    return cand[0] if cand else None

def person(name, unit_id, org_id, create=True):
    name = clean(name)
    if not name or re.search(r'\d', name): return None
    p_ = find_pos(name, unit_id)
    if not p_ and not create: return None
    if not p_:
        disp = re.sub(r'\s*-\s*(WAGWAGO TRADING PLC|NIYAT CONSULTANCY PLC).*$', '', name, flags=re.I)
        p_ = dict(id=uid('pos-erp', key(name)), org=org_id, unit=unit_id, title='Team member · ' + orgs[org_id]['name'], role='employee',
                  level='employee', name=disp, erp=name, email=None, user=None)
        pos.append(p_); new_pos.append(p_)
        for n in {key(name), key(disp)} - {None}: pos_by_key[n].append(p_)
    if not p_.get('email'):
        k_ = key(p_['name'] or name); em = emails.get(k_) or emails.get(key(name))
        if not em:
            t = (k_ or '').split()[:2]
            em = next((v for kk, v in emails.items() if kk and len(t) == 2 and kk.split()[:2] == t), None)
        if em and len(em) == 1: pos_email[p_['id']] = next(iter(em))
    return p_['id']

# ---------------- OKRs ----------------
O = O[O.fiscal_year.isin(['2026/27', '2026']) | O.fiscal_year.isna()].copy()
okr_ids = set(O.id)
objs, okr_place = [], {}
STATUS = {'approved': 'Approved', 'under_execution': 'Approved', 'closed': 'Approved', 'review': 'Submitted', 'draft': 'Draft'}
for r in O.itertuples():
    u, org = place(r.company_id, r.department_id)
    owner = person(r.employee_id, u, org)
    okr_place[r.id] = (u, org, owner)
    kind = orgs[org]['kind']
    objs.append(dict(id=uid('live-okr', r.id), unit_id=u, org_unit_id=org, fiscal_year=FY,
        level={'unit': 'unit', 'department': 'department', 'division': 'division'}.get(kind, 'individual'),
        parent=r.parent_okr_id__id if r.parent_okr_id__id in okr_ids else None, text=clean(r.name),
        weight_to_parent=num(r.parent_okr_weight) or None, owner_position_id=owner, status=STATUS.get(str(r.state), 'Draft'),
        erp_okr_id=int(r.id), sort=int(r.id), origin='erp', own_weight=num(r.weight)))
for o in objs: o['parent_objective_id'] = uid('live-okr', o.pop('parent')) if o['parent'] else None

krs, kr_owner, section = [], {}, {}
K = K[K.okr_id__id.isin(okr_ids)].copy()
K['seq'] = pd.to_numeric(K.sequence, errors='coerce')
for okr, g in K.sort_values(['okr_id__id', 'seq', 'id'], key=lambda s: pd.to_numeric(s, errors='coerce') if s.name != 'okr_id__id' else s).groupby('okr_id__id'):
    sec = None; i = 0
    u, org, owner = okr_place[okr]
    for r in g.itertuples():
        if str(r.display_type) == 'line_section': sec = clean(r.name); continue
        title = clean(r.key_result)
        if not title: continue
        i += 1
        kid = uid('live-kr', r.id)
        o_ = person(r.employee_id, u, org) or owner
        kr_owner[r.id] = (kid, o_, u, org)
        krs.append(dict(id=kid, objective_id=uid('live-okr', okr), title=title, weight=num(r.weight), owner_position_id=o_,
            measure='manual', kr_type='cumulative', aggregation='average', direction='increase', target_mode='annual', state='active',
            erp_kr_text=' — '.join(x for x in [sec, clean(r.expected_outcome), clean(r.standard)] if x) or None,
            erp_line_id=int(r.id), erp_score=num(r.performance_score), erp_actual=num(r.actual_result), sort=i))

# ---------------- activities + progress ----------------
plans = P[P.fiscal_year.isin(['2026/27'])].set_index('id')
A = A[A.plan_id__id.isin(plans.index)].copy()
PA = PA[(PA.period_scope == 'month') & PA.aop_activity_id__id.isin(set(A.id))].copy()
PA['m'] = pd.to_numeric(PA.period_month, errors='coerce'); PA['v'] = pd.to_numeric(PA.actual_amount, errors='coerce')
act_actual = {aid: g for aid, g in PA.groupby('aop_activity_id__id')}
acts = []
for r in A.itertuples():
    pl = plans.loc[r.plan_id__id]
    kr = kr_owner.get(r.okr_line_id__id)
    if kr: _, kr_o, u, org = kr
    else:
        u, org = place(pl.company_id, pl.department_id); kr_o = None
    owner = (person(r.responsible_person, u, org, create=False) if clean(r.responsible_person) else None) or kr_o
    monthly = [num(getattr(r, f'm{i}')) or 0 for i in range(1, 13)]
    act = [None] * 12
    g = act_actual.get(r.id)
    if g is not None:
        for m, v in zip(g.m, g.v):
            if 1 <= m <= 12 and v is not None and not math.isnan(v): act[int(m) - 1] = (act[int(m) - 1] or 0) + v
    acts.append(dict(id=uid('live-act', r.id), unit_id=u, org_unit_id=org, fiscal_year=FY, code=f'ERP-{r.id}', name=clean(r.name),
        department=orgs[org]['name'], uom=clean(r.uom_id), target_logic=clean(r.calc_method) or 'average', monthly=monthly,
        annual_target=num(r.annual_target), key_result_id=kr[0] if kr else None, source='erp', sort=int(r.id),
        erp_activity_id=int(r.id), owner_position_id=owner, responsible=clean(r.responsible_person), plan_name=clean(pl['name']),
        actual_monthly=act))

# ---------------- SQL ----------------
def lit(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(v) if not (isinstance(v, float) and math.isnan(v)) else 'null'
    if isinstance(v, list): return "'{" + ','.join('NULL' if x is None else repr(float(x)) for x in v) + "}'::numeric[]"
    return "'" + str(v).replace("'", "''") + "'"

def upsert(table, rows, cols, extra=None, conflict='id', update=True):
    out = []
    for i in range(0, len(rows), 400):
        chunk = rows[i:i + 400]
        allc = cols + (list(extra) if extra else [])
        vals = ',\n'.join('(' + ','.join([lit(r.get(c)) for c in cols] + [extra[c] for c in extra] if extra else [lit(r.get(c)) for c in cols]) + ')' for r in chunk)
        sets = ', '.join(f'{c}=excluded.{c}' for c in allc if c != 'id')
        out.append(f'insert into public.{table} ({",".join(allc)}) values\n{vals}\non conflict ({conflict}) do ' + (f'update set {sets};' if update else 'nothing;'))
    return out

files = []
# orgs first (parents before children)
oc = ['id', 'name', 'kind', 'unit_id', 'parent_id', 'erp_name']
files.append(('01_orgs', upsert('org_units', new_orgs, oc, update=False)))
pc = ['id', 'org_unit_id', 'unit_id', 'title', 'role', 'level', 'holder_name', 'erp_employee', 'status', 'sort']
prow = [dict(id=p_['id'], org_unit_id=p_['org'], unit_id=p_['unit'], title=p_['title'], role='employee', level='employee', holder_name=p_['name'],
             erp_employee=p_['erp'], status='Filled', sort=900) for p_ in new_pos]
files.append(('02_positions', upsert('positions', prow, pc, update=False) +
    [f"update public.positions set email={lit(e)} where id={lit(i)} and email is null and not exists (select 1 from public.positions x where lower(x.email)=lower({lit(e)}));" for i, e in pos_email.items()]))
objc = ['id', 'unit_id', 'org_unit_id', 'fiscal_year', 'level', 'text', 'weight_to_parent', 'owner_position_id', 'status', 'erp_okr_id', 'sort', 'origin', 'own_weight']
files.append(('03_objectives', upsert('objectives', objs, objc, extra={'space': "'live'"}) +
    ['update public.objectives o set parent_objective_id=v.p::uuid from (values ' + ','.join(f"({lit(o['id'])},{lit(o['parent_objective_id'])})" for o in objs if o['parent_objective_id']) + ') v(i,p) where o.id=v.i::uuid;']))
krc = ['id', 'objective_id', 'title', 'weight', 'owner_position_id', 'measure', 'kr_type', 'aggregation', 'direction', 'target_mode', 'state', 'erp_kr_text', 'erp_line_id', 'erp_score', 'erp_actual', 'sort']
files.append(('04_key_results', upsert('key_results', krs, krc, extra={'space': "'live'"})))
ac = ['id', 'unit_id', 'org_unit_id', 'fiscal_year', 'code', 'name', 'department', 'uom', 'target_logic', 'monthly', 'annual_target', 'key_result_id', 'source', 'sort',
      'erp_activity_id', 'owner_position_id', 'responsible', 'plan_name', 'actual_monthly']
files.append(('05_activities', upsert('activity_plan_lines', acts, ac, extra={'space': "'live'", 'synced_at': 'now()'})))

import os
os.makedirs(OUT, exist_ok=True)
for name, stmts in files:
    n = 0; buf = []; size = 0
    for s in stmts:
        if size + len(s) > 700_000 and buf:
            open(f'{OUT}/{name}_{n}.sql', 'w').write('\n'.join(buf)); n += 1; buf = []; size = 0
        buf.append(s); size += len(s)
    if buf: open(f'{OUT}/{name}_{n}.sql', 'w').write('\n'.join(buf))

owned = sum(1 for a in acts if a['owner_position_id'])
summary = dict(new_orgs=len(new_orgs), new_positions=len(new_pos), emails_set=len(pos_email), objectives=len(objs), key_results=len(krs),
    activities=len(acts), activities_with_owner=owned, activities_named_owner=sum(1 for a in acts if a['responsible']),
    activities_with_kr=sum(1 for a in acts if a['key_result_id']), activities_with_actual=sum(1 for a in acts if any(x is not None for x in a['actual_monthly'])),
    people=len({o['owner_position_id'] for o in objs} | {k['owner_position_id'] for k in krs} | {a['owner_position_id'] for a in acts} - {None}))
ppl = {o['owner_position_id'] for o in objs} | {k['owner_position_id'] for k in krs} | {a['owner_position_id'] for a in acts}
ppl.discard(None)
summary['people_with_email'] = sum(1 for p_ in pos if p_['id'] in ppl and (p_.get('email') or p_['id'] in pos_email))
json.dump(summary, open(f'{OUT}/summary.json', 'w'), indent=1)
json.dump([dict(name=p_['name'], unit=orgs[p_['unit']]['name'], org=orgs[p_['org']]['name'], email=p_.get('email') or pos_email.get(p_['id']), new=p_ in new_pos)
           for p_ in pos if p_['id'] in ppl], open(f'{OUT}/people.json', 'w'), indent=0)
json.dump([dict(name=o['name'], parent=orgs[o['parent_id']]['name'], unit=orgs[o['unit_id']]['name']) for o in new_orgs], open(f'{OUT}/new_orgs.json', 'w'), indent=0)
print(json.dumps(summary))
