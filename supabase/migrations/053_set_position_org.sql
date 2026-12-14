-- 053: change the department (organisation) of a position.
-- Group admins: anywhere. Unit heads and planning heads: inside their own unit. Department and division heads: inside their own department and below.
-- Never the role, email or sign-in, never one's own position, never a position of the same or a higher level.
create or replace function public.set_position_org(pid uuid, org uuid) returns text language plpgsql security definer set search_path = public as $f$
declare p positions; o org_units; me positions; scope uuid[]; ok_roles text[];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from positions where id = pid; select * into o from org_units where id = org;
  if p.id is null or o.id is null then raise exception 'Not found'; end if;
  if p.user_id = auth.uid() and not public.is_group_admin() then raise exception 'Ask your leader or Group Strategy to move you'; end if;
  if public.is_group_admin() then
    update positions set org_unit_id = o.id, unit_id = coalesce(o.unit_id, o.id) where id = pid; return 'ok';
  end if;
  select * into me from positions where user_id = auth.uid() and role in ('unit_head','planning_head','dept_head','div_head')
    order by array_position(array['unit_head','planning_head','dept_head','div_head'], role) limit 1;
  if me.id is null then raise exception 'Only a leader of the department can change it'; end if;
  if me.role in ('unit_head','planning_head') then
    scope := array(select id from org_units where unit_id = me.unit_id or id = me.unit_id);
    ok_roles := case when me.role = 'unit_head' then array['employee','finance','dept_head','div_head','planning_head'] else array['employee','finance','dept_head','div_head'] end;
  else
    scope := public.my_lead_org_ids();
    ok_roles := case when me.role = 'dept_head' then array['employee','div_head'] else array['employee'] end;
  end if;
  if not (p.org_unit_id = any(scope)) or not (o.id = any(scope)) then raise exception 'You can only move people inside your own department or unit'; end if;
  if not (p.role = any(ok_roles)) then raise exception 'You cannot change the department of a position at that level'; end if;
  update positions set org_unit_id = o.id where id = pid; return 'ok';
end $f$;
revoke execute on function public.set_position_org(uuid, uuid) from public, anon;
grant execute on function public.set_position_org(uuid, uuid) to authenticated;
