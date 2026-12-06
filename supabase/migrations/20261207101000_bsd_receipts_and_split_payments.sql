begin;

update public.branches set name='Hybrid BSD' where lower(trim(name))='hybrid bd' and not deleted;

alter table private.receipt_counters add column last_bsd_number bigint;
insert into private.receipt_counters(branch_id,last_bsd_number)
 select id,0 from public.branches where lower(trim(name))='hybrid bsd' and not deleted
 on conflict(branch_id) do update set last_bsd_number=excluded.last_bsd_number;

alter table public.payments
 add column "cashAmount" numeric,
 add column "onlineAmount" numeric,
 drop constraint payments_method_check;
alter table public.payments
 add constraint payments_method_check check(method in ('Cash','QR','Online Transfer','Credit/Debit Card','E-Wallet','Other','Cash + Online')),
 add constraint valid_split_payment check(
  case when method='Cash + Online' then
   status in ('Paid','Partial','Void','Refunded')
   and reference ~ '[^[:space:]]'
   and "cashAmount" is not null and "onlineAmount" is not null
   and "cashAmount">0 and "onlineAmount">0
   and "cashAmount"=round("cashAmount",2) and "onlineAmount"=round("onlineAmount",2)
   and "cashAmount"+"onlineAmount"=amount
  else "cashAmount" is null and "onlineAmount" is null end
 );

create or replace function private.prepare_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare branch text;seq bigint;prefix text;item jsonb;total numeric:=0;qty numeric;price numeric;
begin
 new."customerName":=coalesce(new."customerName",'');
 new."customerEmail":=coalesce(new."customerEmail",'');
 if auth.uid() is null or public.staff_role() is null then raise exception 'Staff access required';end if;
 if new."memberId" is not null then
  select m."branchId" into branch from public.members m join public.memberships ms on ms."memberId"=m.id where m.id=new."memberId" and ms.id=new."membershipId";
  if branch is null or new.items is not null then raise exception 'Invalid membership payment';end if;
  if new."branchId" is not null and new."branchId"<>branch then raise exception 'Payment branch mismatch';end if;
  new."branchId":=branch;
 else
  if new."membershipId" is not null or jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) not between 1 and 20 then raise exception 'Enter 1 to 20 sale items';end if;
  for item in select value from jsonb_array_elements(new.items) loop
   qty:=(item->>'quantity')::numeric;price:=(item->>'unitPrice')::numeric;
   if length(trim(coalesce(item->>'description',''))) not between 1 and 160 or qty is null or qty<1 or qty>999 or qty<>trunc(qty) or price is null or price<=0 or price>999999 or price<>round(price,2) then raise exception 'Invalid sale item';end if;
   total:=total+qty*price;
  end loop;
  if new.amount<>total or new.status<>'Paid' then raise exception 'Sale total must match items and be paid';end if;
 end if;
 if new."branchId" is distinct from public.current_branch() then raise exception 'Unlock the payment branch';end if;
 if new.status in ('Void','Refunded') or new.deleted or new."voidReason" is not null or new."voidedAt" is not null or new."voidedBy" is not null then raise exception 'Invalid new payment';end if;
 if length(new."customerName")>120 or length(new."customerEmail")>254 then raise exception 'Customer details too long';end if;

 update private.receipt_counters set last_bsd_number=last_bsd_number+1
 where branch_id=new."branchId" and last_bsd_number is not null returning last_bsd_number into seq;
 if found then
  new."receiptNumber":='BSD'||lpad(seq::text,greatest(5,length(seq::text)),'0');
 else
  insert into private.receipt_counters(branch_id,last_number) values(new."branchId",1)
  on conflict(branch_id) do update set last_number=private.receipt_counters.last_number+1 returning last_number into seq;
  select case when name ilike '%KIP%' then 'KIP' when name ilike '%BD%' then 'BD' else code end
  into prefix from public.branches where id=new."branchId";
  new."receiptNumber":=prefix||'-'||lpad(seq::text,greatest(6,length(seq::text)),'0');
 end if;
 return new;
end$$;

-- Preserve the current approval implementation and its existing grants, including photo and date handling.
do $migration$
declare definition text; marker text;
begin
 definition:=replace(pg_get_functiondef('public.approve_registration_memberships(uuid,jsonb,text,text)'::regprocedure),E'\r\n',E'\n');
 marker:='payment_method not in (''Cash'',''QR'',''Online Transfer'',''Credit/Debit Card'',''E-Wallet'',''Other'')';
 if position(marker in definition)=0 then raise exception 'Unexpected QR approval payment methods';end if;
 definition:=replace(definition,marker,'payment_method not in (''Cash'',''QR'',''Online Transfer'',''Credit/Debit Card'',''E-Wallet'',''Other'',''Cash + Online'')');
 marker:=replace($old$insert into public.payments(id,"memberId","membershipId",amount,date,method,reference,notes,status)
 values(gen_random_uuid()::text,member_id,membership_id,amount_paid,(now() at time zone 'Asia/Kuala_Lumpur')::date,payment_method,'','QR registration',payment_status)$old$,E'\r\n',E'\n');
 if position(marker in definition)=0 then raise exception 'Unexpected QR approval payment insert';end if;
 definition:=replace(definition,marker,$new$insert into public.payments(id,"memberId","membershipId",amount,date,method,reference,notes,status,"cashAmount","onlineAmount")
 values(gen_random_uuid()::text,member_id,membership_id,amount_paid,(now() at time zone 'Asia/Kuala_Lumpur')::date,payment_method,coalesce(choice->>'reference',''),'QR registration',payment_status,(choice->>'cashAmount')::numeric,(choice->>'onlineAmount')::numeric)$new$);
 execute definition;
end
$migration$;

create or replace function private.daily_reconciliation(report_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare branch text;manager boolean;result jsonb;
begin
 branch:=public.current_branch();manager:=coalesce(public.staff_role() in ('ADMIN','SUPER ADMIN'),false);
 if auth.uid() is null or public.staff_role() is null or branch is null or not public.payment_access() then raise exception 'Unlock branch and Payments first';end if;
 if report_date is null or report_date>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Choose today or an earlier date';end if;
 if not manager and report_date<>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Staff may view today only';end if;
 select jsonb_build_object('date',report_date,'branch',branch,'manager',manager,
 'receipts',count(*),'collected',coalesce(sum(amount) filter(where status in ('Paid','Partial')),0),
 'cash',coalesce(sum(case when method='Cash' then amount else "cashAmount" end) filter(where status in ('Paid','Partial')),0),
 'bank',coalesce(sum(case when method in ('QR','Online Transfer') then amount else "onlineAmount" end) filter(where status in ('Paid','Partial')),0),
 'card',coalesce(sum(amount) filter(where status in ('Paid','Partial') and method='Credit/Debit Card'),0),
 'other',coalesce(sum(amount) filter(where status in ('Paid','Partial') and method not in ('Cash','QR','Online Transfer','Credit/Debit Card','Cash + Online')),0),
 'unpaid',count(*) filter(where status in ('Pending','Overdue')),
 'voided',coalesce(jsonb_agg(jsonb_build_object('receipt',"receiptNumber",'status',status,'amount',amount,'reason',"voidReason",'at',"voidedAt")) filter(where status in ('Void','Refunded')),'[]'::jsonb)) into result
 from public.payments where "branchId"=branch and date=report_date and not deleted;
 if manager then
  result:=result||jsonb_build_object(
   'missing_receipt_count',greatest(0,coalesce((select last_number+coalesce(last_bsd_number,0) from private.receipt_counters where branch_id=branch),0)-(select count(*) from public.payments where "branchId"=branch and "receiptNumber" is not null)),
   'number_gaps',coalesce((
    with received as (
     select case when "receiptNumber" ~ '^BSD[0-9]+$' then 'BSD' else 'Legacy' end as series,
      coalesce(substring("receiptNumber" from '^BSD([0-9]+)$'),substring("receiptNumber" from '-([0-9]+)$'))::bigint as n
     from public.payments where "branchId"=branch and "receiptNumber" is not null
     union all select 'Legacy',last_number+1 from private.receipt_counters where branch_id=branch
     union all select 'BSD',last_bsd_number+1 from private.receipt_counters where branch_id=branch and last_bsd_number is not null
    ), contiguous as (
     select series,n,lag(n,1,0::bigint) over(partition by series order by n) as previous
     from received where n is not null
    )
    select jsonb_agg(gap.entry) from (
     select jsonb_build_object('first',previous+1,'last',n-1)||
      case when series='BSD' then jsonb_build_object('series',series) else '{}'::jsonb end as entry
     from contiguous where n>previous+1 order by series,n limit 100
    ) gap
   ),'[]'::jsonb),
   'memberships_without_collection',coalesce((select jsonb_agg(row) from (select ms.id,m.name,ms.start from public.memberships ms join public.members m on m.id=ms."memberId" where m."branchId"=branch and ms.start=report_date and not ms.deleted and not exists(select 1 from public.payments p where p."membershipId"=ms.id and p.status in ('Paid','Partial') and not p.deleted) limit 100) row),'[]'::jsonb),
   'requests',coalesce((select jsonb_agg(row) from (select r.id,r.kind,r.reason,r.requested_at,p."receiptNumber" as receipt,p.amount from public.payment_requests r join public.payments p on p.id=r.payment_id where p."branchId"=branch and r.status='Pending' order by r.requested_at limit 100) row),'[]'::jsonb));
 end if;
 return result;
end$$;

commit;
