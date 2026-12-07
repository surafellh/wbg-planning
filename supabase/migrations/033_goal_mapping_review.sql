create or replace function public.link_unit_goal() returns trigger language plpgsql as $$
declare g uuid;
begin
  -- an objective on a goal sits directly under it; otherwise an ERP objective picks up its goal from the mapping keys
  if new.unit_goal_id is null and new.erp_okr_id is not null then
    select x.id into g from public.unit_goals x where x.space = new.space and x.unit_id = new.unit_id
      and public.objective_key(new.erp_okr_id, new.text) = any(x.objective_keys) limit 1;
    new.unit_goal_id := g;
  end if;
  if new.unit_goal_id is not null then new.parent_objective_id := null; new.parent_kr_id := null; end if;
  return new;
end $$;
-- new unit pillars
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Service Reliability & Operational Excellence')::uuid, id, 'III', 'Service Reliability & Operational Excellence', 50, 'demo' from public.org_units where name='Wanza Logistics PLC' and kind='unit' on conflict (id) do nothing;
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Innovation & Technology Leadership (AI + ERP + CMS + Super App)')::uuid, id, 'II', 'Innovation & Technology Leadership (AI + ERP + CMS + Super App)', 50, 'demo' from public.org_units where name='Wanza Logistics PLC' and kind='unit' on conflict (id) do nothing;
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Segment-Focused Capital Growth & Free Zone Development')::uuid, id, 'I', 'Capital Growth & Financial Discipline', 50, 'demo' from public.org_units where name='Wanza Logistics PLC' and kind='unit' on conflict (id) do nothing;
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Geez ED Tech'||'|'||'IV Customer Empowerment')::uuid, id, 'IV', 'Customer Empowerment', 50, 'demo' from public.org_units where name='Geez ED Tech' and kind='unit' on conflict (id) do nothing;
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Geez ED Tech'||'|'||'III Operational Excellence')::uuid, id, 'III', 'Operational Excellence', 50, 'demo' from public.org_units where name='Geez ED Tech' and kind='unit' on conflict (id) do nothing;
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Geez ED Tech'||'|'||'VII Sustainable Growth & Impact')::uuid, id, 'VII', 'Sustainable Growth & Impact', 50, 'demo' from public.org_units where name='Geez ED Tech' and kind='unit' on conflict (id) do nothing;
insert into public.unit_pillars(id,unit_id,code,name,sort,space) select md5('demo-up-new|'||'Geez ED Tech'||'|'||'V Talent, Leadership & Organizational Capability')::uuid, id, 'V', 'Talent, Leadership & Organizational Capability', 50, 'demo' from public.org_units where name='Geez ED Tech' and kind='unit' on conflict (id) do nothing;
-- new goals
insert into public.unit_goals(id,pillar_id,unit_id,code,name,description,group_goal_id,link_confirmed,sort,space) select v.gid, v.pid, o.id, v.code, v.name, v.descr, g.id, false, 50, 'demo' from (values
('Wanza Logistics PLC',md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Service Reliability & Operational Excellence')::uuid,md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Deliver reliable, efficient, and operationally excellent logistics services.')::uuid,'III.1','Deliver reliable, efficient, and operationally excellent logistics services.','From the unit strategic plan'),
('Wanza Logistics PLC',md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Innovation & Technology Leadership (AI + ERP + CMS + Super App)')::uuid,md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Lead digital logistics through innovative technologies and integrated business systems.')::uuid,'II.2','Lead digital logistics through innovative technologies and integrated business systems.','From the unit strategic plan'),
('Wanza Logistics PLC',md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Segment-Focused Capital Growth & Free Zone Development')::uuid,md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Strengthen financial discipline, cash control and revenue assurance')::uuid,'I.2','Strengthen financial discipline, cash control and revenue assurance','Proposed goal (not in the strategic plan); link to be confirmed'),
('Wanza Logistics PLC',md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Service Reliability & Operational Excellence')::uuid,md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Maximize fleet and equipment readiness, safety and utilization')::uuid,'III.2','Maximize fleet and equipment readiness, safety and utilization','Proposed goal (not in the strategic plan); link to be confirmed'),
('Wanza Logistics PLC',md5('demo-up-new|'||'Wanza Logistics PLC'||'|'||'Service Reliability & Operational Excellence')::uuid,md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Deliver efficient, safe and secure internal support services')::uuid,'III.1','Deliver efficient, safe and secure internal support services','Proposed goal (not in the strategic plan); link to be confirmed'),
('Wagwago Electric','42f97868-0a02-579a-aa44-efe4c0fbe5f8',md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Improve equipment reliability and machine availability')::uuid,'III.2','Improve equipment reliability and machine availability','From the unit strategic plan'),
('Wagwago Electric','42f97868-0a02-579a-aa44-efe4c0fbe5f8',md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Achieve quality excellence: higher first-pass yield, fewer defects')::uuid,'III.3','Achieve quality excellence: higher first-pass yield, fewer defects','From the unit strategic plan'),
('Wagwago Electric','42f97868-0a02-579a-aa44-efe4c0fbe5f8',md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Ensure accurate inventory and timely material and order delivery')::uuid,'III.1','Ensure accurate inventory and timely material and order delivery','Proposed goal (not in the strategic plan); link to be confirmed'),
('Wagwago Electric','c31da320-adad-58cd-83f9-5df11e1557c3',md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Expand manufacturing capacity through new factory and production lines')::uuid,'I.2','Expand manufacturing capacity through new factory and production lines','From the unit strategic plan'),
('Niyat Consultancy','ba0a235c-839c-5e38-88de-249328be1a7a',md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Standardized Consulting Methodologies, Quality Reviews and Reusable IP')::uuid,'III.3','Standardized Consulting Methodologies, Quality Reviews and Reusable IP','Proposed goal (not in the strategic plan); link to be confirmed'),
('Niyat Consultancy','0d1b5259-ebe9-5e85-8048-cbeeb9e083b0',md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Foster Long-Term Strategic Client Partnerships and Repeat Business')::uuid,'IV.1','Foster Long-Term Strategic Client Partnerships and Repeat Business','From the unit strategic plan'),
('Niyat Consultancy','ba0a235c-839c-5e38-88de-249328be1a7a',md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Achieve World-Class Engineering Delivery Efficiency and Code Quality')::uuid,'III.1','Achieve World-Class Engineering Delivery Efficiency and Code Quality','From the unit strategic plan'),
('Niyat Consultancy','17bec43b-285b-562d-8085-7561839ea9ba',md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Architect and Execute Enterprise Digital Migration (ERP Implementation)')::uuid,'II.2','Architect and Execute Enterprise Digital Migration (ERP Implementation)','From the unit strategic plan'),
('Geez ED Tech',md5('demo-up-new|'||'Geez ED Tech'||'|'||'IV Customer Empowerment')::uuid,md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Raise measurable learner outcomes and future-ready competencies to national and international standards')::uuid,'IV.1','Raise measurable learner outcomes and future-ready competencies to national and international standards','From the unit strategic plan'),
('Geez ED Tech',md5('demo-up-new|'||'Geez ED Tech'||'|'||'III Operational Excellence')::uuid,md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Assure curriculum relevance and quality through continuous evaluation and improvement')::uuid,'III.3','Assure curriculum relevance and quality through continuous evaluation and improvement','From the unit strategic plan'),
('Geez ED Tech',md5('demo-up-new|'||'Geez ED Tech'||'|'||'IV Customer Empowerment')::uuid,md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Grow and retain the customer base')::uuid,'IV.2','Grow and retain the customer base','From the unit strategic plan'),
('Geez ED Tech','b8c73732-bfa0-509f-890a-22ccb1a6e98c',md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Build lasting partnerships and a trusted GET brand')::uuid,'VI.1','Build lasting partnerships and a trusted GET brand','From the unit strategic plan'),
('Geez ED Tech','cb26556b-b938-5736-b32b-bdd5d9006a90',md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Diversify revenue and raise investment readiness')::uuid,'I.1','Diversify revenue and raise investment readiness','From the unit strategic plan'),
('Geez ED Tech',md5('demo-up-new|'||'Geez ED Tech'||'|'||'VII Sustainable Growth & Impact')::uuid,md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Strengthen financial resilience and prove social impact')::uuid,'VII.1','Strengthen financial resilience and prove social impact','From the unit strategic plan'),
('Geez ED Tech',md5('demo-up-new|'||'Geez ED Tech'||'|'||'IV Customer Empowerment')::uuid,md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Personalize learning through learner data and responsible AI')::uuid,'IV.3','Personalize learning through learner data and responsible AI','From the unit strategic plan'),
('Geez ED Tech',md5('demo-up-new|'||'Geez ED Tech'||'|'||'V Talent, Leadership & Organizational Capability')::uuid,md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Build leadership, governance and workforce capability, including IP stewardship')::uuid,'V.1','Build leadership, governance and workforce capability, including IP stewardship','From the unit strategic plan'),
('Trucksload Logistics Solutions PLC','96165316-14bc-5c70-a9e5-6c5866a7d412',md5('demo-ug-new|'||'Trucksload Logistics Solutions PLC'||'|'||'TL-P5-G1. Build an integrated and collaborative logistics ecosystem that creates shared value across stakeholders')::uuid,'VI.1','TL-P5-G1. Build an integrated and collaborative logistics ecosystem that creates shared value across stakeholders','From the unit strategic plan'),
('Corporate Supply Chain','1fb23c5a-dc0e-340d-f4ce-dbae1c0524e5',md5('demo-ug-new|'||'Corporate Supply Chain'||'|'||'Drive team performance and accountability')::uuid,'V.2','Drive team performance and accountability','Proposed goal (not in the strategic plan); link to be confirmed'),
('Group Technology Office','c1a8412f-cd01-1c8b-3128-34d9eb4e98ef',md5('demo-ug-new|'||'Group Technology Office'||'|'||'Deliver digital solutions that improve business-unit operations')::uuid,'III.1','Deliver digital solutions that improve business-unit operations','Proposed goal (not in the strategic plan); link to be confirmed'),
('PMO','03c74fac-3e21-e9d6-9ff6-da603e5a82de',md5('demo-ug-new|'||'PMO'||'|'||'Deliver the strategic portfolio on time under one governance framework')::uuid,'III.1','Deliver the strategic portfolio on time under one governance framework','Proposed goal (not in the strategic plan); link to be confirmed')
) v(u,pid,gid,code,name,descr) join public.org_units o on o.name=v.u and o.kind='unit' join public.group_goals g on g.code=v.code on conflict (id) do nothing;
-- fixes
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = 'II.2'), group_goal_id), name = coalesce(null, name) where id = '157d8590-b99f-52a3-b18a-7a5875ae9b2c';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = 'V.2'), group_goal_id), name = coalesce(null, name) where id = 'd20d3267-7308-5780-a566-99c1c11d7bf1';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = 'III.3'), group_goal_id), name = coalesce(null, name) where id = 'fa6cd7fc-0a78-5c5b-9bcf-345ace281e2a';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = 'II.3'), group_goal_id), name = coalesce(null, name) where id = 'b11b35c6-ae48-58cd-b751-8e0c31fcc4b0';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = 'III.1'), group_goal_id), name = coalesce(null, name) where id = 'ce709561-415e-5539-998d-572be4af136e';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = 'VII.1'), group_goal_id), name = coalesce(null, name) where id = 'fd0378a1-b441-501f-8a8f-c5f53d3420c4';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = null), group_goal_id), name = coalesce('Assure financial integrity, investment controls and external audit readiness', name) where id = 'c6f83778-c505-69be-0a35-b5e184912d32';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = null), group_goal_id), name = coalesce('Assure partner, third-party and intercompany controls', name) where id = 'e2614f59-0905-11fc-e430-ab03d4aea90e';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = null), group_goal_id), name = coalesce('Keep facilities, fleet and assets reliable and well used', name) where id = 'b6c6ae80-960a-30b4-54f2-90d30ada79a0';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = null), group_goal_id), name = coalesce('Make Group CSR and ESG impact visible and credible', name) where id = '5d7f8af2-cd00-d36c-c8c1-66cdf4c29119';
update public.unit_goals set group_goal_id = coalesce((select id from public.group_goals where code = null), group_goal_id), name = coalesce('Embed ESG and impact accountability in the project lifecycle', name) where id = '10fa74ce-dbd6-466e-fc31-873f680020a3';
-- assignments (objective id prefixes, demo roots)
update public.objectives o set unit_goal_id = v.g from (values
('bea4e51b-ca14-5ce5-8d95-d8bd3cc1d05b'::uuid,'dec47548 ad9bba52 94139a6b d151be9a de6529ae fd3dfa51 9e9f27e6 16806a9a 650720e1 05aa40d0'),
(md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Lead digital logistics through innovative technologies and integrated business systems.')::uuid,'71e958b8 7b20b6f5 8da27ad1 c71c382f a7b169ac 2da4a13f 08955f90 90fe129d d16d02d2 23134014 48822b61 2141125b 2c9bb7d1 df1e2d50 2ac1b963 f604554e edd558a5 71dc317d 46bf7626 a816eaa0 f591789e aae837eb e538c89c 8b8413c5 6c61394e cbd04419 1faf5449 9779b8dd 76d1d879 546463dc 3852d850 6517219d 758f51d3 6f9291ed 2aa8dff8 3bcbd4b4 0832330d f650567c'),
('befa5057-14b3-56cd-934f-201acade7bd2'::uuid,'b646e0a2 a5c54f15 7a6aa995 92b00c8e 9140e2e6 c4679375 007287f6 f44fff34 a4471122 d71714bc be2d1191 fcd73003'),
('c341abf7-36e4-5949-bf09-6f6eda912323'::uuid,'257fb856 1a2e7ff7 7a359523 46935b56 e7fb4e29 92567634 1ca5287f 0745dcd1 09a000ae 1553027a fe1eb178 d344bf8c ae7326b2 68126156 6241a5b7 6da2d9d5 e7c8e49e 92e46ca7 4b4e8ebe 68dcfe51 cab59c07 80e4995b a2567c15 09176d6d a6e6e9c8 0992ed30 54d0509b 40fbdf26 a6dd3043 b2c1d95b 1a107b3f acc9a293 41c9b310 8c8a1061 485192fb 322d3fd2'),
('e0133ed1-7fe4-534f-9e80-cf12d4bf1f4a'::uuid,'bb66119a 4fd19626 d560bdb6 0041354d 6b10bb26 6053013c 6d37e20d 35531162 01d2b0c6'),
(md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Strengthen financial discipline, cash control and revenue assurance')::uuid,'d674f0c9 a51217e2 a23738d4 beb0ffd3 58667b12 3bb34114 e7242c43 f2500e0d 1dea0df1 f6bcde1c 593f165a 7cfa6570 c34cd97a aa4e6b96 f3643fbf 682e82f6 48364282 43842c8b 467dc53b 65ae1688 b4a5eff3 0648e24d 25830019 fa0cca5d c8e556bf'),
(md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Deliver efficient, safe and secure internal support services')::uuid,'d0225613 883308f6 9cc250a4 b77fccad c23f61e5 c187b8b8 752c2cda 6b964f15 ed00fef3 5e5f992d c2de46e1 05077a45 55182a61 90232f31 ec9b1463 122f9489 430d05e2 dfb31964 fb9a4e38 9595cb8d 05b558f7 4e2e183f 9e488650 e662a2d1 285f61e7 5e5999e9 3ed2e17e 3e76d87d 40bcc6a4 fa40e1ad 0181d8cd e47cce2c e29726b6'),
(md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Maximize fleet and equipment readiness, safety and utilization')::uuid,'b52200c5 f56a3093 5aaa0479 d5605e25 b7c9ec32 9a6d61e5 6057077d 595e0781 c1a0fb1a e3b2b2d0 31bac665 a7748b45 8cee4cdb c2fb7d99 dc7eaeb4 e6d078b8 f8b58f0b 379f87c2 06d3e50c ea384108 08cb642c 8b2b5cfb 1684ed32 b00ac53b 1cf38574 90e94b3f 62d7ef04 3684c2a3'),
(md5('demo-ug-new|'||'Wanza Logistics PLC'||'|'||'Deliver reliable, efficient, and operationally excellent logistics services.')::uuid,'e61f0783 638325de 31a472ac 7062e4cf 07b558fa c0464892 3887c250 efa3e071 4bba5e78 5bc917e4 410f434b 3418ac1c 8c0dd2ae 35edf847 5ce39518 57ee1600 8a2d2dee 80d37dfa 201a0038 205aa5f5 a532dcc8 492bd316 e07d4245 4a0127fd 5051dd81 0a1a0baa 1807770f 1b4c4b40 71346f06 294b2b01 a04b3035 e5c992ce dbf0cec0 d25b4c77 fbde37eb 55f09e8f 10d39d17 c205f1dc 6eafe324 3bb51a29 f23681cf 115012d4 9d4599b9 282884ce 87e8555f 69eba4b1 fa1ed673 da7a869a 83c6d35e f74be13b db6ee822 3e3ddd26 7cb81dcc f22c755d 1962a677 18b4fa0f c9408c4f cf6410a5 7508744d 5392414b 95b05a99 ad1ffe16 de5d0e2a 3e1dab19 1ccf59bf 47d7f7e9 6e8872bb 02d3c5df ff78bec8 2f2b48aa e2bbd4f1 44394f33 1f20fc3d af80aab2 a23482f8 7c7dd1dc 34cf9f51 29b64323 a3a121ca 1a29ae6c dd2d165e 07a64735 adca0732 2337ceb3 24407bf8 44c5ef90 cfd05938 78a40237 0539888e 88109129 16948634 63ef36f4 61b5b9f0 f68ffa44 1012554a 0970ed07 54ed7640 1bff5f6b fbfc67f5 e578dc40 3f185761 33d7d6ba 4a3496f2 a5744244 eb70fe8c 375dcfa0 ff4a88df 39efc78d'),
(md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Ensure accurate inventory and timely material and order delivery')::uuid,'a09bc4d2 b6e77574 39d43c4a a16da042 a16cce0e 85f9a9ff ba396704 c50299aa'),
(md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Improve equipment reliability and machine availability')::uuid,'4a2d8d82 2d4420fc 186b8cbb e00f2ee3 da9626c2 aaf6ea91 290870fb f787054e a0737d03 a168cbd0 604b5b14 ffc94ed3 574d6ca4 ce195e62 4ac0b22b 299ffe41'),
('6f5ea17f-43fe-5315-b79f-54aaa8dd740a'::uuid,'d45b93d8 d1f808ea e86e9d8a 68048c45 4e44c9fe c3736cd0 065dada7 d6e65b5f f3c168d8 341486f8 b2325b55 268182ca 22e9025f 140b16d3 f38fdb74 6cbe5703 ea3554f3 2afcf73c ff6fd72c 57d3d61c 9e927bbc 0813dc04 04c52bf3 94589f25 0d81eef6'),
('2e62bd46-006e-5a7d-a237-9d50302ff6ab'::uuid,'ded14512'),
('d0bda11c-7eba-54d6-bbde-b9fafb3ccc03'::uuid,'3cc2392a'),
('659ca474-4b9b-5f3f-a8f6-5d1cf858d799'::uuid,'55fe381f'),
('f813871d-fc74-5f05-936e-5afa83447d61'::uuid,'e5886c30 36d4cfa6'),
('157d8590-b99f-52a3-b18a-7a5875ae9b2c'::uuid,'3f0556f9 9eb4f235'),
(md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Achieve quality excellence: higher first-pass yield, fewer defects')::uuid,'4df5114d 765f4363 74486eaa a34772b4 d89a8a2d 18659898 5251603a ad88ce2b 3b4eae7b c94fded6 40b497b7 9803f280 4a862b0c b40735c2 8e220fde d0e21a17'),
(md5('demo-ug-new|'||'Wagwago Electric'||'|'||'Expand manufacturing capacity through new factory and production lines')::uuid,'4ba1b639'),
('0fc368f4-4399-532c-be70-161e8760d6f4'::uuid,'007e841f fab32764 298107a9 cd03c417 51f35a0d 122bc56b da1c733b 8aa64118 18111f44 bc464a3a 5e4b2b01 6f7fcd18 0356e455 1ce2e6b4 5e1c0ced b988bf49 da3cf18c b3f5fcea 87401a5b 0c10f467 c8648062'),
(md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Standardized Consulting Methodologies, Quality Reviews and Reusable IP')::uuid,'22ae6868 403b2c6e 8a7e5e11 f088acf4 194b9b15 edc95f8a bfb9a806 c66bb256 dd69eca6'),
('a812b7c9-9abf-5cc8-bfd2-5543b147b74f'::uuid,'4dc3eb42 26048e04'),
('9ff60574-717d-5120-bbd5-42b319191485'::uuid,'77292e16'),
('d20d3267-7308-5780-a566-99c1c11d7bf1'::uuid,'a3b95a03'),
('538ab1be-b1d9-5013-843c-aab359449ce7'::uuid,'b0648df4 a6978c19 035594eb 94fbc431 b2035041 92cf841e 164f7a20 47497800 807dc047 c63eac6d'),
('bde0901f-8018-598b-af84-bd3c3833685c'::uuid,'0283a178 3a244c8a e2664a0c 1a6c855f 493bb721 aee5a34e c88bc74a f5b2f70d 71e40515 2ddc55a9'),
(md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Foster Long-Term Strategic Client Partnerships and Repeat Business')::uuid,'a0fadad5 5048b0f4'),
(md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Achieve World-Class Engineering Delivery Efficiency and Code Quality')::uuid,'44f8fa79 ac891697 b0e12b07 df930e3c 99660be3 21f93547 d819a753 52c447f4 85e3ed87 fd8d2c6e 1d454419 28d2b9f8 3099f18a 8eca26df 2578beae'),
(md5('demo-ug-new|'||'Niyat Consultancy'||'|'||'Architect and Execute Enterprise Digital Migration (ERP Implementation)')::uuid,'c7885fd9 90aa8e68 b378be2a 9afe023d 416ec0f9 d02de5ee eb910abe 88b8e232 da1eeedb a0ec9074 11689150 947edcce'),
('6e2ba967-c829-5b40-923c-1ce298663f2f'::uuid,'ba7e7db5'),
('b11b35c6-ae48-58cd-b751-8e0c31fcc4b0'::uuid,'0e6253f4'),
('fd0378a1-b441-501f-8a8f-c5f53d3420c4'::uuid,'c7e16be2'),
('ce709561-415e-5539-998d-572be4af136e'::uuid,'fdd50bad'),
('a21abef2-494b-58b7-bca1-760de6f993cb'::uuid,'4563439c f1d74add e63ee457 8d8d2056 042563bd 292acea5 4252e4ac 52aa9a3d 7eacefd8 bf9e1782 eeb1fcc5 f9201385 51e2b21b'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Diversify revenue and raise investment readiness')::uuid,'f3a3254f a71e07ae 6dcc0606 9ea2fb55'),
('fa6cd7fc-0a78-5c5b-9bcf-345ace281e2a'::uuid,'4c57a0f3 86c65cb1 95d7331c bb5c0b91 0cc039d7 8107d717 8a86fa03 17ed3098 2c0ef3fe 42440cb9 99ce1141 a26080f2 ced0c527'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Personalize learning through learner data and responsible AI')::uuid,'769c4873'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Assure curriculum relevance and quality through continuous evaluation and improvement')::uuid,'20ccf5aa 838d03ee fe918cc0 d1a8261e ee757d28 14b10a44 5de9cebe'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Build leadership, governance and workforce capability, including IP stewardship')::uuid,'ee2bb6c7 90eb584a f37de41f 6dd755e6 3f44914f 7b5c227f 6b66000a 07dd9a10 44f317ca ee4e9650 b569c196 55a8f0a5'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Raise measurable learner outcomes and future-ready competencies to national and international standards')::uuid,'25114053 1d63841a 292e5d22 f2870bea 616fc5ce'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Grow and retain the customer base')::uuid,'21f8a76e d56759c5 d9862d8b 2629805b e4947b95'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Strengthen financial resilience and prove social impact')::uuid,'3aa53685 f3486323 e19e7735'),
(md5('demo-ug-new|'||'Geez ED Tech'||'|'||'Build lasting partnerships and a trusted GET brand')::uuid,'9e4ce0b9 9e666905'),
(md5('demo-ug-new|'||'Trucksload Logistics Solutions PLC'||'|'||'TL-P5-G1. Build an integrated and collaborative logistics ecosystem that creates shared value across stakeholders')::uuid,'04632776'),
('e879a165-8e80-0ed3-5a6f-6b0b10e12d64'::uuid,'3408f26f'),
('56d264cc-dbad-99e8-b4f9-30b339b31373'::uuid,'a788e477'),
('863c137e-3e7d-f88e-dc74-a90c37ca1f2d'::uuid,'e681b0e6'),
('87ff139f-e611-b757-73a9-5b12a03df396'::uuid,'dd40dabb'),
('85afcdff-35ec-8e92-afa0-13d6f8ddabb9'::uuid,'9377f48a'),
('9d40fa2d-56ae-4e8c-a4ee-a6c90018930e'::uuid,'e14f6e5b'),
('bb7b8b25-0dd4-d4d6-b753-29bfd75d3d6f'::uuid,'74143e9d'),
('5feca265-6035-5aec-78eb-04d61af745c7'::uuid,'3918ba52'),
('4252bf4e-ca7b-5ee9-bc9e-ac51ebfb5eb6'::uuid,'926528b7'),
('db5c520a-7edb-4b09-1976-7af92dafac4f'::uuid,'db5f0a82'),
('4b41a0d5-0026-07d3-444c-0acf55ca185e'::uuid,'374058de 365dd43a'),
('4713997e-f491-ab2a-e4e7-e026f15ffc3f'::uuid,'ddc72bee 8915827e'),
('331d08f7-fa71-41d1-e915-42117c1b63e3'::uuid,'af6b2d4f efc7b3f7'),
('e560db8a-7bf6-e6d8-eb44-3f390612b2f3'::uuid,'9a1a0a0b'),
('2ed33b49-6076-ecf7-896a-5e4e98514645'::uuid,'9a1cd611'),
('edbbf66e-bc3e-0fa6-3b62-b8c108e0b7f4'::uuid,'7fb982c2'),
('317cff95-f704-21f3-99ac-a8654a5fe840'::uuid,'a21ac1f7'),
('b6c6ae80-960a-30b4-54f2-90d30ada79a0'::uuid,'4ebfaaa1 e5b6ce1c 7b30d811'),
('e3a940c7-0169-ede1-9cc9-3c919e85f1bb'::uuid,'efae53e9'),
('e52ece75-f3f9-a365-13eb-99abdc0b7893'::uuid,'1d6de07a'),
('51dd22a8-8824-c5c0-fab9-856d5624ecc1'::uuid,'c9deea39'),
('c6f83778-c505-69be-0a35-b5e184912d32'::uuid,'463b6bb2'),
('0ca6a81a-aa42-aa46-29ce-882e8eabc76e'::uuid,'efa13bad'),
('73175c55-db56-91da-544d-6c9bebe2a229'::uuid,'ee3eb6f9'),
(md5('demo-ug-new|'||'Group Technology Office'||'|'||'Deliver digital solutions that improve business-unit operations')::uuid,'e0689844'),
('5634d5b2-3189-750a-acf3-d4ae3065f820'::uuid,'8f3aeedd'),
('ab5e3045-cbfa-b0a8-ad72-632f930201ef'::uuid,'c3d7ec2d'),
('9570bbdc-1fce-6428-beee-95d0b8c90304'::uuid,'ca289e45'),
('bc1cf392-eecd-26e8-10ee-977ea42cda76'::uuid,'6f0248f2 5b1ea006 3c1a3407 0e811dae'),
('24a18608-ea4b-0cb6-ff3a-631a05f5cb21'::uuid,'b8baac77 ea040bf7 47acd037'),
('b5d01a4a-60d3-193e-d167-1988f19c2d08'::uuid,'6f7becd6 89fe8402 a8b62b47'),
('60257d5e-d5ce-fad7-5832-667fe1f5d54e'::uuid,'7d128444 a8c9a7b3 d67731a2'),
('28b7ade7-700d-d384-5e8e-8569452d6217'::uuid,'1b8d3313'),
('0ba9cbf1-40ad-a27f-018a-4b0787f3682f'::uuid,'62d55eba'),
('587e5cc6-7663-3610-42db-7dba464975b9'::uuid,'963b1968 a253ff75'),
('76249fd5-b14c-58d9-df8a-3c85d5976d54'::uuid,'e70eea84'),
('eff4d6a6-8715-e5a6-240f-a23480aab610'::uuid,'17a9f321'),
(md5('demo-ug-new|'||'PMO'||'|'||'Deliver the strategic portfolio on time under one governance framework')::uuid,'10d54cbe'),
('d238b4e0-c4b8-e04b-5cd7-c172523be079'::uuid,'e9b00bf9'),
('e17ffc2b-29b4-1a67-bd55-20abb6fdff9a'::uuid,'edf03bb0 1c4e8d29'),
('f11408e4-c169-7856-f489-6eda21c82ce7'::uuid,'69b7c320 73f0662b'),
('c9e1e9b4-0dc8-f227-1a1d-bd4f729456fe'::uuid,'40a163e4'),
('9a5c6ca9-f19a-db5c-b93f-91cd917ff2b8'::uuid,'4c2c14ad a8f158c1'),
('6672afb6-2629-1bb4-e9d9-63ff3ed03cab'::uuid,'52ac826a'),
('40d29d80-76c4-a596-a680-7d602dd68d63'::uuid,'8947a9c8'),
('36c57a63-a61b-9e09-4dab-292e66fa8182'::uuid,'992663fb b0f4ca6a e54c158f 30384db3'),
('36349cff-c8ab-cd8c-ed76-7ba65e22eeb3'::uuid,'e3cb03c6 eaf9cd0b b6ef2b1a 18806b82 c2e02148 50a5bd57'),
('19d861fb-f469-2ac2-a945-46e5c7ee24a7'::uuid,'f55268ee fc4d2431 d92a9b98'),
('5d8fc387-3eed-9f21-1748-cf8395561444'::uuid,'be64ea09 aefe5df3 9f5431ca'),
('577f78b1-e000-f5bb-81b1-d2d6e57e9e80'::uuid,'e68e923d 15e00f20 8802e54c 2f1e12a4'),
('77595563-44f4-09ac-bbca-233b2e38fc3c'::uuid,'2a72203c a54f1a56 3d28e83c'),
('3898a2de-9763-333a-4401-b211138ff1ea'::uuid,'a03b3549'),
('028594dd-4650-59c6-e27d-ddd02f18e44e'::uuid,'2f08256f'),
('1117afdb-50d4-29eb-921c-0f9ac053dbdf'::uuid,'c036d78b 46b13767 d521b854'),
('9eea2f30-c85e-41e3-64bb-a821fd44df45'::uuid,'a3f38812 2aecee37'),
('405a4d1f-72d7-9683-0eeb-e128f3362210'::uuid,'349d75e9 7a43bb33'),
('ac548f14-c9eb-4bb3-30f4-e39a699f20cf'::uuid,'9aef9fb2'),
('ec3e9912-96ad-8bf4-9550-f10a513d39b1'::uuid,'781aaf64'),
('1eb9492a-a9aa-d7da-874d-5403527afb20'::uuid,'984d8971'),
('171600a5-78f6-8bb2-31dc-996377b0aae6'::uuid,'24c16a53'),
('ec176f4c-e85f-6757-6d65-76ebf9733c57'::uuid,'683f4369 10907ed6 6bd0ce2d ffad3e86'),
('ea39377b-f772-20a5-17b0-41c1d389b853'::uuid,'e76381be 49097f39 8e5278d4 9ae88f74'),
('aa80c0ae-c2f0-3d97-5c5b-db945bd1767f'::uuid,'f146620e b078cba0'),
('f95b9d12-beae-1c89-0a3b-e37c5bfef33d'::uuid,'78aa3c9d'),
('3482fc14-eb33-6ac6-834b-24808c3f30d6'::uuid,'db9a8b5e 415c0473'),
('891128a3-3d12-2d84-8009-ba1d2e87b8c1'::uuid,'0be41f50'),
(md5('demo-ug-new|'||'Corporate Supply Chain'||'|'||'Drive team performance and accountability')::uuid,'9e125e69')
) v(g, ids) where o.space = 'demo' and left(o.id::text, 8) = any(string_to_array(v.ids, ' '));
-- keep the mapping reproducible: each goal records the objectives now on it (ERP OKR id + title)
update public.unit_goals g set objective_keys = k.keys from (select unit_goal_id, array_agg(distinct public.objective_key(erp_okr_id, text)) keys from public.objectives
  where space = 'demo' and erp_okr_id is not null and unit_goal_id is not null group by 1) k where g.id = k.unit_goal_id;
update public.unit_goals g set objective_keys = null where g.space = 'demo' and not exists (select 1 from public.objectives o where o.unit_goal_id = g.id);
