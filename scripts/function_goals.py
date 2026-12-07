"""Corporate functions: each objective (ERP OKR id) aligned to a Group pillar with a function-specific goal and the closest
Group goal. Goals with no OKR id are proposed for pillars the function has no objective on yet. Prints SQL for Live."""
import uuid, json, sys
NS = uuid.UUID('6f1c1d2e-8a51-4c0e-9a57-7d2b1e0c0a11'); uid = lambda *p: str(uuid.uuid5(NS, '|'.join(map(str, p))))
G = {  # function -> list of (group goal code, proposed goal, ERP OKR ids, why)
 'Corporate Supply Chain': [
  ('III.1', 'Deliver efficient, cost-effective and timely procurement for all units', [4433], 'Objective: Achieve Operational Excellence in Supply Chain'),
  ('III.3', 'Ensure compliant, transparent local sourcing', [], 'Covered through the department objective "Drive Efficient, Cost-Effective, and Compliant Local Procurement", which cascades from Wagwago Electric'),
  ('I.2', 'Release working capital through sourcing savings and lean inventory', [], 'Proposed: no objective yet'),
  ('II.2', 'Run procurement end to end in the ERP', [], 'Proposed: no objective yet'),
  ('IV.1', 'Supply business units reliably and on time', [], 'Proposed: no objective yet'),
  ('V.1', 'Build procurement and logistics competence', [], 'Proposed: no objective yet'),
  ('VI.1', 'Build a qualified, strategic supplier base', [], 'Proposed: no objective yet'),
  ('VII.4', 'Introduce sustainable and local sourcing', [], 'Proposed: no objective yet')],
 'Group Finance Function': [
  ('I.2', 'Allocate capital to the highest-return investments', [5985], 'Objective: Optimize Capital Allocation for Value Creation'),
  ('I.1', 'Keep Group liquidity and cash ready for operations and investment', [5986], 'Objective: Ensure group liquidity & cash availability'),
  ('I.1', 'Mobilize and use bank financing efficiently', [5987], 'Objective: Optimize bank financing & facility utilization'),
  ('III.1', 'Secure timely LC and foreign currency for imports', [5988], 'Objective: Improve LC & foreign currency management for imports'),
  ('I.2', 'Maximize returns on own-source funds', [5989], 'Objective: Maximize Return on Own-Source Funds'),
  ('VI.4', 'Lower the cost of funds through strong banking partnerships', [5990], 'Objective: Reduce Cost of Funds & Bank Charges'),
  ('II.2', 'Build innovative financing and finance analytics capability', [5991], 'Objective: Strengthen Research & Product Innovation Capability (Finance)'),
  ('III.3', 'Standardize the Group planning and budgeting cycle', [5992], 'Objective: Institutionalize the Group annual planning & budgeting cycle'),
  ('III.1', 'Deliver timely budget-vs-actual analysis for decisions', [5993], 'Objective: Deliver timely budget vs. actual performance analysis'),
  ('I.2', 'Improve forecast accuracy for cash and capital decisions', [5994], 'Objective: Improve forecast accuracy'),
  ('IV.1', 'Serve business units with timely finance support', [], 'Proposed: no objective yet'),
  ('V.1', 'Build finance team capability', [], 'Proposed: no objective yet'),
  ('VII.3', 'Strengthen financial sustainability and ESG reporting', [], 'Proposed: no objective yet')],
 'Group IA & BA': [
  ('III.3', 'Standardize audit practice to professional standards', [4506], 'Objective: Strengthen Quality Excellence & Standardization'),
  ('VI.4', 'Strengthen governance through audit readiness and corrective action', [4508], 'Objective: Strengthen external audit readiness and corrective action'),
  ('V.2', 'Build the IA&BA function and accountability culture', [4509], 'Objective: Establish and operationalize IA&BA'),
  ('I.2', 'Assure controls over capital and investment', [], 'Proposed: no objective yet'),
  ('II.2', 'Use data analytics in audit', [], 'Proposed: no objective yet'),
  ('IV.4', 'Assure customer-facing processes', [], 'Proposed: no objective yet'),
  ('VII.3', 'Assure ethics and ESG compliance', [], 'Proposed: no objective yet')],
 'Group Marketing Function': [
  ('V.1', 'Build a capable, standardized marketing team', [4603], 'Objective: Build a high-performing and standardized marketing organization'),
  ('IV.4', 'Build a trusted corporate brand', [4617], 'Objective: Build Customer Trust, Transparency & Community Impact'),
  ('III.1', 'Harmonize business-unit marketing plans and reviews', [4618], 'Objective: Improve Efficiency, Quality & Throughput Across All Operations (marketing plans)'),
  ('VI.1', 'Grow revenue through leads, corporate clients and partnerships', [4619], 'Objective: Establish High-Value Partnerships for Growth, Innovation & Market Access'),
  ('II.2', 'Run marketing on ERP/CRM data', [4620], 'Objective: Strengthen Quality Excellence & Standardization (ERP/CRM data)'),
  ('VII.2', 'Engage stakeholders and communities', [5995], 'Objective: Stakeholder engagement and corporate communication'),
  ('IV.1', 'Execute market plans that improve customer experience', [5996], 'Objective: Market execution and excellence'),
  ('IV.3', 'Commercialize new products and services', [6011], 'Objective: Commercialization Plan'),
  ('I.1', 'Support investor and financier communication', [], 'Proposed: no objective yet')],
 'Group Research & Development': [
  ('II.1', 'Deliver applied R&D and commercialize products', [4442], 'Objective: Build Applied R&D, Product Development & Commercialization Capability'),
  ('I.2', 'Give investment decisions sound technical feasibility', [], 'Covered through the department objective "Technical feasibility"'),
  ('III.2', 'Support plants with engineering delivery', [], 'Covered through the department objective "Engineering delivery"'),
  ('V.1', 'Build technical talent', [], 'Covered through the department objective "Talent development and Technical Capability Building"'),
  ('IV.3', 'Design products around customer needs', [], 'Proposed: no objective yet'),
  ('VI.1', 'Partner with universities and technology partners', [], 'Proposed: no objective yet'),
  ('VII.4', 'Develop solar and clean-energy solutions', [], 'Proposed: no objective yet')],
 'Group Strategy Office': [
  ('III.1', 'Make the strategy executable through an aligned AOP', [4404], 'Objective: Develop an Aligned Group AOP and Effectively Monitor Its Execution'),
  ('VII.1', 'Refine the Group strategy for sustainable growth', [4430], 'Objective: Refine and Strengthen the Group Strategy for Sustainable Growth and Performance'),
  ('III.3', 'Standardize performance planning and evaluation', [4468], 'Objective: Optimize Business Planning and Performance'),
  ('VI.3', 'Align units into one Wagwago ecosystem', [4615, 4626], 'Objective: Drive Strategic Alignment and Execution'),
  ('I.2', 'Direct capital to strategic priorities', [], 'Proposed: no objective yet (strategy office as capital allocator)'),
  ('II.4', 'Run a disciplined innovation pipeline', [], 'Proposed: no objective yet'),
  ('IV.1', 'Track market and competitor insight', [], 'Proposed: no objective yet'),
  ('V.2', 'Build strategy execution capability in units', [], 'Proposed: no objective yet')],
 'Group Technology Office': [
  ('II.2', 'Digitize Group processes on one ERP backbone', [4510, 4515], 'Objective: Drive Digital Transformation to Improve Cost, Speed & Scalability'),
  ('II.3', 'Build the Super App and digital platforms', [4516, 4517], 'Objective: Achieve Digital Product Leadership & Platform Expansion'),
  ('I.2', 'Prioritize technology investment by value', [], 'Proposed: no objective yet'),
  ('III.2', 'Keep IT infrastructure reliable', [], 'Proposed: no objective yet'),
  ('IV.2', 'Open digital channels for customers', [], 'Proposed: no objective yet'),
  ('V.1', 'Build digital skills across the Group', [], 'Proposed: no objective yet'),
  ('VI.1', 'Build technology partnerships', [], 'Proposed: no objective yet'),
  ('VII.4', 'Secure and energy-efficient IT', [], 'Proposed: no objective yet')],
 'HR and General Service': [
  ('V.1', 'Attract and develop the talent the Group needs', [4485], 'Objective: Strategic Talent Management (Acquisition & Development)'),
  ('V.2', 'Plan the workforce and manage performance', [4486], 'Objective: Strategic HR Planning & Performance Management'),
  ('II.2', 'Digitize HR and administration', [4487], 'Objective: Digital HR and Administration'),
  ('V.3', 'Build an engaged, healthy workforce', [4488], 'Objective: Employee Engagement & Wellbeing'),
  ('III.2', 'Maintain safe, reliable facilities', [4489], 'Objective: Enhance Facility Management Operation'),
  ('III.1', 'Run the fleet efficiently at lower cost', [4490, 5425], 'Objective: Enhance Fleet Management Operation / Fleet Operations & Transport Management'),
  ('I.2', 'Keep people cost within budget', [], 'Proposed: no objective yet'),
  ('IV.1', 'Serve employees and units with fast HR services', [], 'Proposed: no objective yet'),
  ('VI.1', 'Partner with universities and training providers', [], 'Proposed: no objective yet'),
  ('VII.2', 'Ensure a safe, fair and compliant workplace', [], 'Proposed: no objective yet')],
 'PMO': [
  ('I.2', 'Deliver capital projects on time and within budget', [4669], 'Objective: Ensure effective project delivery and measurable results through strong M&E'),
  ('VI.4', 'Govern the project portfolio with clear accountability', [4670], 'Objective: Ensure Operational Plan Alignment'),
  ('II.2', 'Deliver digital projects on time', [4675], 'Objective (Digital PMO): Ensure Efficient and Successful Project Delivery'),
  ('III.3', 'Standardize project governance and reporting', [4676], 'Objective (Digital PMO): Align Projects with Organizational Strategy and Enhance Governance'),
  ('IV.1', 'Keep sponsors and business units satisfied with project delivery', [], 'Proposed: no objective yet'),
  ('V.1', 'Build project management capability', [], 'Proposed: no objective yet'),
  ('VII.1', 'Realize project benefits and sustainability outcomes', [], 'Proposed: no objective yet')],
 'Lead Executive Assistance (LEA)': [
  ('VI.3', 'Coordinate the CEO office across units', [4454], 'Objective: Build a Unified Wagwago Ecosystem')],
}
units, gg, gp = json.load(open(sys.argv[1]))  # {name:id}, {code:id}, {pillar code: (id,name,sort)}
out = ['-- unit pillars mirror the Group pillars for each corporate function (Live)']
for u, goals in G.items():
    uidu = units[u]
    for pc, (pid, pname, sort) in gp.items():
        out.append(f"insert into public.unit_pillars(id,unit_id,code,name,sort,space) values ('{uid('live-up', uidu, pc)}','{uidu}','{pc}','{pname.replace(chr(39), chr(39)*2)}',{sort},'live') on conflict (id) do update set name=excluded.name;")
    for i, (code, name, okrs, why) in enumerate(goals):
        pc = code.split('.')[0]; gid = uid('live-ug', uidu, code, name)
        arr = "'{" + ','.join(map(str, okrs)) + "}'::int[]"
        desc = why.replace("'", "''")
        out.append(f"insert into public.unit_goals(id,pillar_id,unit_id,code,name,description,group_goal_id,link_confirmed,sort,space,erp_okr_ids) values ('{gid}','{uid('live-up', uidu, pc)}','{uidu}','{code}','{name.replace(chr(39), chr(39)*2)}','{desc}','{gg[code]}',false,{i},'live',{arr}) on conflict (id) do update set name=excluded.name, description=excluded.description, group_goal_id=excluded.group_goal_id, erp_okr_ids=excluded.erp_okr_ids;")
print('\n'.join(out))
