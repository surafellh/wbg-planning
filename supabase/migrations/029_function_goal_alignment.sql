-- 029: corporate functions — each objective aligned to a Group pillar through a function-specific goal linked to the closest Group goal.
-- Goals with no ERP OKR id are proposed for pillars the function has no objective on yet. Live space only.
alter table public.unit_goals add column if not exists erp_okr_ids integer[];
-- An ERP objective with no parent picks up its goal automatically when it is (re)loaded.
create or replace function public.link_unit_goal() returns trigger language plpgsql as $$
begin
  if new.unit_goal_id is null and new.parent_objective_id is null and new.parent_kr_id is null and new.erp_okr_id is not null then
    select g.id into new.unit_goal_id from public.unit_goals g where g.space = new.space and g.unit_id = new.unit_id and new.erp_okr_id = any(g.erp_okr_ids) limit 1;
  end if;
  return new;
end $$;
drop trigger if exists objectives_link_unit_goal on public.objectives;
create trigger objectives_link_unit_goal before insert or update on public.objectives for each row execute function public.link_unit_goal();
with fu(u) as (values ('Corporate Supply Chain'),('Group Finance Function'),('Group IA & BA'),('Group Marketing Function'),('Group Research & Development'),('Group Strategy Office'),('Group Technology Office'),('HR and General Service'),('PMO'),('Lead Executive Assistance (LEA)'))
insert into public.unit_pillars(id, unit_id, code, name, sort, space)
select md5('live-up|'||o.id||'|'||p.code)::uuid, o.id, p.code, p.name, p.sort, 'live' from fu join public.org_units o on o.name = fu.u and o.kind = 'unit' cross join public.group_pillars p
on conflict (id) do update set name = excluded.name;
with v(u, code, name, okrs, why, s) as (values
('Corporate Supply Chain','III.1','Deliver efficient, cost-effective and timely procurement for all units','{4433}','Objective: Achieve Operational Excellence in Supply Chain',0),
('Corporate Supply Chain','III.3','Ensure compliant, transparent local sourcing','{}','Covered through the department objective "Drive Efficient, Cost-Effective, and Compliant Local Procurement", which cascades from Wagwago Electric',1),
('Corporate Supply Chain','I.2','Release working capital through sourcing savings and lean inventory','{}','Proposed: no objective yet',2),
('Corporate Supply Chain','II.2','Run procurement end to end in the ERP','{}','Proposed: no objective yet',3),
('Corporate Supply Chain','IV.1','Supply business units reliably and on time','{}','Proposed: no objective yet',4),
('Corporate Supply Chain','V.1','Build procurement and logistics competence','{}','Proposed: no objective yet',5),
('Corporate Supply Chain','VI.1','Build a qualified, strategic supplier base','{}','Proposed: no objective yet',6),
('Corporate Supply Chain','VII.4','Introduce sustainable and local sourcing','{}','Proposed: no objective yet',7),
('Group Finance Function','I.2','Allocate capital to the highest-return investments','{5985}','Objective: Optimize Capital Allocation for Value Creation',0),
('Group Finance Function','I.1','Keep Group liquidity and cash ready for operations and investment','{5986}','Objective: Ensure group liquidity & cash availability',1),
('Group Finance Function','I.1','Mobilize and use bank financing efficiently','{5987}','Objective: Optimize bank financing & facility utilization',2),
('Group Finance Function','III.1','Secure timely LC and foreign currency for imports','{5988}','Objective: Improve LC & foreign currency management for imports',3),
('Group Finance Function','I.2','Maximize returns on own-source funds','{5989}','Objective: Maximize Return on Own-Source Funds',4),
('Group Finance Function','VI.4','Lower the cost of funds through strong banking partnerships','{5990}','Objective: Reduce Cost of Funds & Bank Charges',5),
('Group Finance Function','II.2','Build innovative financing and finance analytics capability','{5991}','Objective: Strengthen Research & Product Innovation Capability (Finance)',6),
('Group Finance Function','III.3','Standardize the Group planning and budgeting cycle','{5992}','Objective: Institutionalize the Group annual planning & budgeting cycle',7),
('Group Finance Function','III.1','Deliver timely budget-vs-actual analysis for decisions','{5993}','Objective: Deliver timely budget vs. actual performance analysis',8),
('Group Finance Function','I.2','Improve forecast accuracy for cash and capital decisions','{5994}','Objective: Improve forecast accuracy',9),
('Group Finance Function','IV.1','Serve business units with timely finance support','{}','Proposed: no objective yet',10),
('Group Finance Function','V.1','Build finance team capability','{}','Proposed: no objective yet',11),
('Group Finance Function','VII.3','Strengthen financial sustainability and ESG reporting','{}','Proposed: no objective yet',12),
('Group IA & BA','III.3','Standardize audit practice to professional standards','{4506}','Objective: Strengthen Quality Excellence & Standardization',0),
('Group IA & BA','VI.4','Strengthen governance through audit readiness and corrective action','{4508}','Objective: Strengthen external audit readiness and corrective action',1),
('Group IA & BA','V.2','Build the IA&BA function and accountability culture','{4509}','Objective: Establish and operationalize IA&BA',2),
('Group IA & BA','I.2','Assure controls over capital and investment','{}','Proposed: no objective yet',3),
('Group IA & BA','II.2','Use data analytics in audit','{}','Proposed: no objective yet',4),
('Group IA & BA','IV.4','Assure customer-facing processes','{}','Proposed: no objective yet',5),
('Group IA & BA','VII.3','Assure ethics and ESG compliance','{}','Proposed: no objective yet',6),
('Group Marketing Function','V.1','Build a capable, standardized marketing team','{4603}','Objective: Build a high-performing and standardized marketing organization',0),
('Group Marketing Function','IV.4','Build a trusted corporate brand','{4617}','Objective: Build Customer Trust, Transparency & Community Impact',1),
('Group Marketing Function','III.1','Harmonize business-unit marketing plans and reviews','{4618}','Objective: Improve Efficiency, Quality & Throughput Across All Operations (marketing plans)',2),
('Group Marketing Function','VI.1','Grow revenue through leads, corporate clients and partnerships','{4619}','Objective: Establish High-Value Partnerships for Growth, Innovation & Market Access',3),
('Group Marketing Function','II.2','Run marketing on ERP/CRM data','{4620}','Objective: Strengthen Quality Excellence & Standardization (ERP/CRM data)',4),
('Group Marketing Function','VII.2','Engage stakeholders and communities','{5995}','Objective: Stakeholder engagement and corporate communication',5),
('Group Marketing Function','IV.1','Execute market plans that improve customer experience','{5996}','Objective: Market execution and excellence',6),
('Group Marketing Function','IV.3','Commercialize new products and services','{6011}','Objective: Commercialization Plan',7),
('Group Marketing Function','I.1','Support investor and financier communication','{}','Proposed: no objective yet',8),
('Group Research & Development','II.1','Deliver applied R&D and commercialize products','{4442}','Objective: Build Applied R&D, Product Development & Commercialization Capability',0),
('Group Research & Development','I.2','Give investment decisions sound technical feasibility','{}','Covered through the department objective "Technical feasibility"',1),
('Group Research & Development','III.2','Support plants with engineering delivery','{}','Covered through the department objective "Engineering delivery"',2),
('Group Research & Development','V.1','Build technical talent','{}','Covered through the department objective "Talent development and Technical Capability Building"',3),
('Group Research & Development','IV.3','Design products around customer needs','{}','Proposed: no objective yet',4),
('Group Research & Development','VI.1','Partner with universities and technology partners','{}','Proposed: no objective yet',5),
('Group Research & Development','VII.4','Develop solar and clean-energy solutions','{}','Proposed: no objective yet',6),
('Group Strategy Office','III.1','Make the strategy executable through an aligned AOP','{4404}','Objective: Develop an Aligned Group AOP and Effectively Monitor Its Execution',0),
('Group Strategy Office','VII.1','Refine the Group strategy for sustainable growth','{4430}','Objective: Refine and Strengthen the Group Strategy for Sustainable Growth and Performance',1),
('Group Strategy Office','III.3','Standardize performance planning and evaluation','{4468}','Objective: Optimize Business Planning and Performance',2),
('Group Strategy Office','VI.3','Align units into one Wagwago ecosystem','{4615,4626}','Objective: Drive Strategic Alignment and Execution',3),
('Group Strategy Office','I.2','Direct capital to strategic priorities','{}','Proposed: no objective yet (strategy office as capital allocator)',4),
('Group Strategy Office','II.4','Run a disciplined innovation pipeline','{}','Proposed: no objective yet',5),
('Group Strategy Office','IV.1','Track market and competitor insight','{}','Proposed: no objective yet',6),
('Group Strategy Office','V.2','Build strategy execution capability in units','{}','Proposed: no objective yet',7),
('Group Technology Office','II.2','Digitize Group processes on one ERP backbone','{4510,4515}','Objective: Drive Digital Transformation to Improve Cost, Speed & Scalability',0),
('Group Technology Office','II.3','Build the Super App and digital platforms','{4516,4517}','Objective: Achieve Digital Product Leadership & Platform Expansion',1),
('Group Technology Office','I.2','Prioritize technology investment by value','{}','Proposed: no objective yet',2),
('Group Technology Office','III.2','Keep IT infrastructure reliable','{}','Proposed: no objective yet',3),
('Group Technology Office','IV.2','Open digital channels for customers','{}','Proposed: no objective yet',4),
('Group Technology Office','V.1','Build digital skills across the Group','{}','Proposed: no objective yet',5),
('Group Technology Office','VI.1','Build technology partnerships','{}','Proposed: no objective yet',6),
('Group Technology Office','VII.4','Secure and energy-efficient IT','{}','Proposed: no objective yet',7),
('HR and General Service','V.1','Attract and develop the talent the Group needs','{4485}','Objective: Strategic Talent Management (Acquisition & Development)',0),
('HR and General Service','V.2','Plan the workforce and manage performance','{4486}','Objective: Strategic HR Planning & Performance Management',1),
('HR and General Service','II.2','Digitize HR and administration','{4487}','Objective: Digital HR and Administration',2),
('HR and General Service','V.3','Build an engaged, healthy workforce','{4488}','Objective: Employee Engagement & Wellbeing',3),
('HR and General Service','III.2','Maintain safe, reliable facilities','{4489}','Objective: Enhance Facility Management Operation',4),
('HR and General Service','III.1','Run the fleet efficiently at lower cost','{4490,5425}','Objective: Enhance Fleet Management Operation / Fleet Operations & Transport Management',5),
('HR and General Service','I.2','Keep people cost within budget','{}','Proposed: no objective yet',6),
('HR and General Service','IV.1','Serve employees and units with fast HR services','{}','Proposed: no objective yet',7),
('HR and General Service','VI.1','Partner with universities and training providers','{}','Proposed: no objective yet',8),
('HR and General Service','VII.2','Ensure a safe, fair and compliant workplace','{}','Proposed: no objective yet',9),
('PMO','I.2','Deliver capital projects on time and within budget','{4669}','Objective: Ensure effective project delivery and measurable results through strong M&E',0),
('PMO','VI.4','Govern the project portfolio with clear accountability','{4670}','Objective: Ensure Operational Plan Alignment',1),
('PMO','II.2','Deliver digital projects on time','{4675}','Objective (Digital PMO): Ensure Efficient and Successful Project Delivery',2),
('PMO','III.3','Standardize project governance and reporting','{4676}','Objective (Digital PMO): Align Projects with Organizational Strategy and Enhance Governance',3),
('PMO','IV.1','Keep sponsors and business units satisfied with project delivery','{}','Proposed: no objective yet',4),
('PMO','V.1','Build project management capability','{}','Proposed: no objective yet',5),
('PMO','VII.1','Realize project benefits and sustainability outcomes','{}','Proposed: no objective yet',6),
('Lead Executive Assistance (LEA)','VI.3','Coordinate the CEO office across units','{4454}','Objective: Build a Unified Wagwago Ecosystem',0))
insert into public.unit_goals(id, pillar_id, unit_id, code, name, description, group_goal_id, link_confirmed, sort, space, erp_okr_ids)
select md5('live-ug|'||o.id||'|'||v.code||'|'||v.name)::uuid, md5('live-up|'||o.id||'|'||split_part(v.code, '.', 1))::uuid, o.id, v.code, v.name, v.why, g.id, false, v.s, 'live', v.okrs::int[]
from v join public.org_units o on o.name = v.u and o.kind = 'unit' join public.group_goals g on g.code = v.code
on conflict (id) do update set name = excluded.name, description = excluded.description, group_goal_id = excluded.group_goal_id, erp_okr_ids = excluded.erp_okr_ids;
update public.objectives o set unit_goal_id = g.id from public.unit_goals g
 where o.space = 'live' and g.space = 'live' and o.unit_id = g.unit_id and o.erp_okr_id = any(g.erp_okr_ids) and o.unit_goal_id is null and o.parent_objective_id is null and o.parent_kr_id is null;
