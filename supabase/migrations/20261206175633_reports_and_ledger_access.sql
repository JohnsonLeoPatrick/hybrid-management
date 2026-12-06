begin;

create or replace function public.payment_access() returns boolean
language sql stable security definer set search_path='' as $$
 select public.staff_role() is not null and exists (
  select 1 from auth.sessions where user_id=auth.uid() and id=(auth.jwt()->>'session_id')::uuid
 );
$$;

create table private.reports_credential (
 singleton boolean primary key default true check (singleton),
 password_hash text not null
);
create table private.reports_attempts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 failures integer not null default 0,
 locked_until timestamptz
);
create table private.reports_sessions (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null
);
alter table private.reports_credential enable row level security;
alter table private.reports_attempts enable row level security;
alter table private.reports_sessions enable row level security;
revoke all on private.reports_credential, private.reports_attempts, private.reports_sessions from public, anon, authenticated;

create function private.reports_access() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(public.staff_role() in ('ADMIN','SUPER ADMIN'),false) and exists (
  select 1 from private.reports_sessions r
  join auth.sessions s on s.id=r.session_id and s.user_id=r.user_id
  where r.user_id=auth.uid() and r.session_id=(auth.jwt()->>'session_id')::uuid and r.expires_at>now()
 );
$$;

create function private.set_reports_password(report_password text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.staff_role() is distinct from 'SUPER ADMIN' or public.staff_access() is distinct from true then
  raise exception 'Unlock Staff as a super admin first';
 end if;
 if report_password is null or length(report_password)<7 or octet_length(report_password)>72 then
  raise exception 'Use at least 7 characters and at most 72 bytes';
 end if;
 perform pg_advisory_xact_lock(9465);
 insert into private.reports_credential(password_hash)
 values(extensions.crypt(report_password,extensions.gen_salt('bf',12)))
 on conflict (singleton) do update set password_hash=excluded.password_hash;
 delete from private.reports_sessions;
 delete from private.reports_attempts;
end;
$$;

create function private.verify_reports_password(report_password text, for_export boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare sid uuid; credential text; attempts private.reports_attempts;
begin
 if not coalesce(public.staff_role() in ('ADMIN','SUPER ADMIN'),false) then return false; end if;
 sid=(auth.jwt()->>'session_id')::uuid;
 if sid is null or not exists(select 1 from auth.sessions where id=sid and user_id=auth.uid()) then return false; end if;
 perform pg_advisory_xact_lock_shared(9465);
 select password_hash into credential from private.reports_credential;
 if credential is null then return false; end if;
 insert into private.reports_attempts(user_id) values(auth.uid()) on conflict do nothing;
 select * into strict attempts from private.reports_attempts where user_id=auth.uid() for update;
 if attempts.locked_until>now() then return false; end if;
 if report_password is null or octet_length(report_password)>72 or extensions.crypt(report_password,credential)<>credential then
  update private.reports_attempts set
   failures=case when locked_until<=now() then 1 else failures+1 end,
   locked_until=case when locked_until<=now() then null when failures+1>=5 then now()+interval '15 minutes' end
  where user_id=auth.uid();
  return false;
 end if;
 update private.reports_attempts set failures=0,locked_until=null where user_id=auth.uid();
 if for_export is false then
  insert into private.reports_sessions(session_id,user_id,expires_at)
  values(sid,auth.uid(),now()+interval '15 minutes')
  on conflict (session_id) do update set expires_at=excluded.expires_at;
 end if;
 return true;
end;
$$;

create function private.lock_reports() returns void
language sql security definer set search_path='' as $$
 delete from private.reports_sessions where user_id=auth.uid() and session_id=(auth.jwt()->>'session_id')::uuid;
$$;

revoke all on function private.reports_access(),private.set_reports_password(text),private.verify_reports_password(text,boolean),private.lock_reports() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.reports_access(),private.set_reports_password(text),private.verify_reports_password(text,boolean),private.lock_reports() to authenticated;

create function public.reports_access() returns boolean
language sql stable security invoker set search_path='' as $$ select private.reports_access() $$;
create function public.set_reports_password(report_password text) returns void
language sql security invoker set search_path='' as $$ select private.set_reports_password(report_password) $$;
create function public.verify_reports_password(report_password text,for_export boolean) returns boolean
language sql security invoker set search_path='' as $$ select private.verify_reports_password(report_password,for_export) $$;
create function public.lock_reports() returns void
language sql security invoker set search_path='' as $$ select private.lock_reports() $$;
revoke all on function public.reports_access(),public.set_reports_password(text),public.verify_reports_password(text,boolean),public.lock_reports() from public, anon;
grant execute on function public.reports_access(),public.set_reports_password(text),public.verify_reports_password(text,boolean),public.lock_reports() to authenticated;

commit;
