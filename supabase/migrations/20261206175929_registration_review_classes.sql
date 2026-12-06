begin;

create function public.approve_registration_with_classes(
 request_id uuid, selected_memberships jsonb, payment_method text, payment_status text, selected_classes text[]
) returns text
language plpgsql security invoker set search_path='' as $$
declare
 request public.registration_requests;
 approved_member_id text;
begin
 if public.staff_role() is null then raise exception 'Staff access required'; end if;

 -- Match the lock order of the existing approval and workspace write functions.
 perform pg_catalog.pg_advisory_xact_lock(824312);
 select * into request from public.registration_requests where id=request_id for update;
 if not found then raise exception 'Registration was not found'; end if;
 if request.status='APPROVED' then return request."memberId"; end if;
 if request.status<>'PENDING' then raise exception 'Only pending requests can be approved'; end if;

 if exists (
  select 1 from pg_catalog.unnest(selected_classes) as chosen(class_id)
  where not exists (
   select 1 from public.classes c
   where c.id=chosen.class_id and c."branchId"=request."branchId" and not c.deleted
  )
 ) then
  raise exception 'Select classes from the registration branch';
 end if;

 approved_member_id=public.approve_registration_memberships(request_id, selected_memberships, payment_method, payment_status);
 update public.members m
 set "classIds"=array(select distinct class_id from pg_catalog.unnest(m."classIds"||selected_classes) as chosen(class_id) order by class_id)
 where m.id=approved_member_id and m."branchId"=request."branchId";
 if not found then raise exception 'Could not enroll the member in the selected classes'; end if;

 return approved_member_id;
end;
$$;

revoke all on function public.approve_registration_with_classes(uuid,jsonb,text,text,text[]) from public,anon,authenticated;
grant execute on function public.approve_registration_with_classes(uuid,jsonb,text,text,text[]) to authenticated;

commit;
