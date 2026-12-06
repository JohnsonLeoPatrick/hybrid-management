-- Registration signatures use the same branch staff permissions as the associated request.
begin;
alter table public.registration_requests add column signature jsonb;

create or replace function public.registration_options(branch_code text) returns jsonb
language sql stable security definer set search_path=public as $$
 select jsonb_build_object(
  'hybridFormVersion',case when lower(b.code) in ('52200','bd','bsd') then 2 else 1 end,
  'branch',jsonb_build_object('id',b.id,'name',b.name,'code',b.code)
 )
 from public.branches b
 where b.active and not b.deleted
  and (lower(b.code)=lower(branch_code)
   or (lower(branch_code) in ('52200','bd','bsd') and lower(b.code) in ('52200','bd','bsd')))
 order by (b.code='52200') desc, (lower(b.code)=lower(branch_code)) desc, b.id
 limit 1
$$;

create or replace function public.submit_registration(branch_code text, details jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
 b public.branches;
 bsd boolean;
 phone_key text;
 birth date;
 malaysia_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
 member_age integer;
 answers jsonb;
 question_key text;
 signed_strokes jsonb;
 stroke jsonb;
 point jsonb;
 point_count integer := 0;
 has_signature boolean := false;
begin
 if octet_length((details - 'photo' - 'signature')::text)>8192 then raise exception 'Registration details are too large';end if;
 if length(coalesce(details->>'photo',''))>140000 or coalesce(details->>'photo','') !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$' then
  raise exception 'Upload a clear photo of yourself';
 end if;
 begin
  if right(encode(decode(substr(details->>'photo',24),'base64'),'hex'),4)<>'ffd9' then raise exception 'Invalid JPEG';end if;
 exception when others then raise exception 'Choose a valid photo and upload it again';end;
 if coalesce((details->>'consent')::boolean,false) is not true then raise exception 'Consent is required';end if;
 if length(coalesce(details->>'company',''))>0 then return jsonb_build_object('received',true);end if;

 select * into b from public.branches
 where active and not deleted
  and (lower(code)=lower(branch_code)
   or (lower(branch_code) in ('52200','bd','bsd') and lower(code) in ('52200','bd','bsd')))
 order by (code='52200') desc, (lower(code)=lower(branch_code)) desc, id
 limit 1;
 if not found then raise exception 'This branch is not accepting registrations';end if;
 bsd := lower(b.code) in ('52200','bd','bsd');

 if length(trim(coalesce(details->>'name',''))) not between 2 and 120 then raise exception 'Enter your full name (2-120 characters)';end if;
 phone_key := regexp_replace(coalesce(details->>'phone',''),'[^0-9]','','g');
 if length(phone_key) not between 7 and 20 then raise exception 'Enter a valid phone number';end if;
 if length(coalesce(details->>'ic',''))>40 or length(coalesce(details->>'email',''))>254 or length(coalesce(details->>'address',''))>500 or length(coalesce(details->>'notes',''))>1000 or length(coalesce(details->>'emergencyName',''))>120 or length(coalesce(details->>'emergencyPhone',''))>30 or length(coalesce(details->>'gender',''))>30 then raise exception 'One or more fields are too long';end if;
 if coalesce(details->>'email','')<>'' and details->>'email' !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address';end if;
 if coalesce(details->>'dob','')<>'' then
  if bsd and details->>'dob' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Enter a valid date of birth';end if;
  birth := (details->>'dob')::date;
  if birth > (case when bsd then malaysia_today else current_date end) or birth<date '1900-01-01' then raise exception 'Enter a valid date of birth';end if;
 end if;

 answers := details->'formAnswers';
 if jsonb_typeof(answers) is distinct from 'object' then raise exception 'Complete the Hybrid membership application';end if;
 if coalesce(details->>'email','')='' or coalesce(details->>'dob','')='' or length(trim(coalesce(details->>'address','')))=0 then raise exception 'Email, date of birth and current address are required';end if;
 if coalesce(details->>'gender','') not in ('Male','Female') then raise exception 'Select your gender';end if;
 if length(regexp_replace(coalesce(details->>'emergencyPhone',''),'[^0-9]','','g')) not between 7 and 20 then raise exception 'Enter a valid emergency contact number';end if;
 if bsd then
  member_age := extract(year from age(malaysia_today,birth))::integer;
  if member_age not between 0 and 125 then raise exception 'Enter a valid age';end if;
  answers := jsonb_set(answers,'{age}',to_jsonb(member_age));
 else
  if coalesce(answers->>'age','') !~ '^[0-9]{1,3}$' then raise exception 'Enter a valid age';end if;
  if (answers->>'age')::integer not between 1 and 125 then raise exception 'Enter a valid age';end if;
 end if;

 foreach question_key in array array['heart','chestPain','dizziness','diabetes','asthma','joint','otherHealth'] loop
  if coalesce(answers->'health'->>question_key,'') not in ('Yes','No') then raise exception 'Answer every health background question';end if;
 end loop;
 if coalesce(answers->>'referral','') not in ('I live nearby','Google','Family/Friends','Social media','Other') then raise exception 'Select how you found out about Hybrid';end if;
 if answers->>'referral'='Other' and length(trim(coalesce(answers->>'referralOther','')))=0 then raise exception 'Specify how you found out about Hybrid';end if;
 if coalesce(answers->'responses'->>'2011207499','') not in ('Name :','Phone no:') then raise exception 'Select the emergency contact detail';end if;
 foreach question_key in array array['1873781823','1429873490','497265150','780259237','663793279'] loop
  if coalesce(answers->'responses'->>question_key,'') <> 'Yes' then raise exception 'Confirm all required rules and regulations acknowledgements';end if;
 end loop;

 if bsd then
  if coalesce(details->>'ic','') !~ '[^[:space:]]' then raise exception 'Enter your IC or passport number';end if;
  if coalesce(answers->>'medication','') not in ('Yes','No') then raise exception 'Answer the medication question';end if;
  if answers->>'medication'='Yes' then
   if jsonb_typeof(answers->'medicationDetails') is distinct from 'string'
    or coalesce(answers->>'medicationDetails','') !~ '[^[:space:]]' then raise exception 'List the medication you are taking';end if;
   if length(answers->>'medicationDetails')>1000 then raise exception 'Keep your medication list to 1,000 characters or fewer';end if;
  else
   answers := jsonb_set(answers,'{medicationDetails}','""'::jsonb);
  end if;
  if coalesce(answers->>'surgery','') not in ('Yes','No') then raise exception 'Answer the surgery or operation question';end if;
  if member_age<=17 then
   if jsonb_typeof(answers->'responses'->'1407106604.name') is distinct from 'string'
    or coalesce(answers->'responses'->>'1407106604.name','') !~ '[^[:space:]]'
    or length(answers->'responses'->>'1407106604.name')>120 then raise exception 'Enter your Parent/Guardian name';end if;
   if jsonb_typeof(answers->'responses'->'1407106604.phone') is distinct from 'string'
    or length(coalesce(answers->'responses'->>'1407106604.phone',''))>30
    or length(regexp_replace(coalesce(answers->'responses'->>'1407106604.phone',''),'[^0-9]','','g')) not between 7 and 20 then raise exception 'Enter a valid Parent/Guardian phone number';end if;
   if coalesce(answers->'responses'->>'1846661132','') <> 'Yes' then raise exception 'Confirm that your Parent/Guardian has given permission';end if;
  end if;

  -- Each stroke contains ordered points on the same 600×180 grid used by the signature pad.
  signed_strokes := details->'signature';
  if jsonb_typeof(signed_strokes) is distinct from 'array' or octet_length(signed_strokes::text)>20000 then
   raise exception 'Draw your signature before submitting';
  end if;
  for stroke in select value from jsonb_array_elements(signed_strokes) loop
   if jsonb_typeof(stroke) is distinct from 'array' then raise exception 'Draw your signature again';end if;
   if jsonb_array_length(stroke)=0 then raise exception 'Draw your signature again';end if;
   for point in select value from jsonb_array_elements(stroke) loop
    point_count := point_count+1;
    if point_count>1024 or jsonb_typeof(point) is distinct from 'array' then raise exception 'Draw your signature again';end if;
    if jsonb_array_length(point)<>2
     or jsonb_typeof(point->0) is distinct from 'number' or jsonb_typeof(point->1) is distinct from 'number'
     or point->>0 !~ '^[0-9]{1,3}$' or point->>1 !~ '^[0-9]{1,3}$' then raise exception 'Draw your signature again';end if;
    if (point->>0)::integer>600 or (point->>1)::integer>180 then raise exception 'Draw your signature again';end if;
    has_signature := has_signature or point<>stroke->0;
   end loop;
  end loop;
  if not has_signature then raise exception 'Draw your signature before submitting';end if;
 end if;

 -- Keep submission limits and duplicate handling atomic without exposing previous details.
 perform pg_advisory_xact_lock(hashtextextended('qr-registration:'||b.id,0));
 if exists(select 1 from public.registration_requests where "branchId"=b.id and "phoneKey"=phone_key and status='PENDING') then return jsonb_build_object('received',true);end if;
 if (select count(*) from public.registration_requests where "branchId"=b.id and "phoneKey"=phone_key and "checkedInAt">now()-interval '24 hours')>=3 then raise exception 'Please speak to reception to complete your registration';end if;
 if (select count(*) from public.registration_requests where "branchId"=b.id and "checkedInAt">now()-interval '1 hour')>=100 then raise exception 'Registration is busy. Please speak to reception';end if;
 insert into public.registration_requests("branchId",name,phone,"phoneKey",email,ic,dob,gender,address,"emergencyName","emergencyPhone",notes,"formAnswers",photo,signature)
 values(b.id,trim(details->>'name'),trim(details->>'phone'),phone_key,lower(trim(coalesce(details->>'email',''))),trim(coalesce(details->>'ic','')),birth,coalesce(details->>'gender',''),coalesce(details->>'address',''),coalesce(details->>'emergencyName',''),coalesce(details->>'emergencyPhone',''),coalesce(details->>'notes',''),answers,details->>'photo',signed_strokes);
 return jsonb_build_object('received',true);
end $$;

revoke all on function public.registration_options(text), public.submit_registration(text,jsonb) from public;
grant execute on function public.registration_options(text), public.submit_registration(text,jsonb) to anon,authenticated;
commit;
