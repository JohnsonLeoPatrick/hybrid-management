import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateHybridRegistration, HEALTH_QUESTIONS, registrationAge, registrationLink } from '../lib/registration';
import type { RegistrationDetails } from '../types/onboarding';
import source from '../lib/hybrid-google-form.json';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const details: RegistrationDetails = {name:'New Member',phone:'0123334444',email:'new@example.com',ic:'',dob:'1995-01-01',gender:'Male',address:'Kuala Lumpur',emergencyName:'',emergencyPhone:'0125554444',notes:'',consent:true,company:'',photo:'data:image/jpeg;base64,/9j/2Q==',formAnswers:{age:31,relationshipStatus:'Single',health:Object.fromEntries(['heart','chestPain','dizziness','diabetes','asthma','joint','otherHealth'].map(key=>[key,'No'])),healthDetails:'',referral:'Google',referralOther:''}};
test('Hybrid signup requires every health answer and original required personal fields',()=>{
 details.formAnswers!.responses = Object.fromEntries(source.fields.filter(field => field.required && field.options.length).map(field=>[field.id,field.options[0]]));
 assert.equal(HEALTH_QUESTIONS.length,7);
 assert.equal(validateHybridRegistration(details),'');
 assert.notEqual(validateHybridRegistration({...details,photo:''} as RegistrationDetails),'');
 for(const key of ['email','dob','address','emergencyPhone','photo'] as const) assert.notEqual(validateHybridRegistration({...details,[key]:''}),'',key);
 for(const [key] of HEALTH_QUESTIONS) assert.notEqual(validateHybridRegistration({...details,formAnswers:{...details.formAnswers!,health:{...details.formAnswers!.health,[key]:''}}}),'',key);
 assert.notEqual(validateHybridRegistration({...details,gender:'Other'}),'');
 assert.notEqual(validateHybridRegistration({...details,formAnswers:{...details.formAnswers!,referral:'Other',referralOther:''}}),'');
 for (const field of source.fields.filter(field => field.required && field.options.length === 1)) {
  assert.notEqual(validateHybridRegistration({...details,formAnswers:{...details.formAnswers!,responses:{...details.formAnswers!.responses,[field.id]:''}}}),'',field.label);
 }
});

test('BSD computes age from the birthday and generates the new QR link', () => {
 assert.equal(registrationAge('2008-12-07', '2026-12-06'), 17);
 assert.equal(registrationAge('2008-12-07', '2026-12-07'), 18);
 assert.equal(registrationAge('2008-02-29', '2026-02-28'), 17);
 assert.equal(registrationAge('2008-02-29', '2026-03-01'), 18);
 assert.equal(registrationAge('2008-02-30', '2026-12-07'), null);
 assert.equal(registrationAge('2026-12-08', '2026-12-07'), null);
 assert.equal(registrationLink('https://example.com', 'BD'), 'https://example.com/join/bsd');
 assert.equal(registrationLink('https://example.com', '52200'), 'https://example.com/join/bsd');
});

test('database rejects missing answers and privately retains the complete application',async()=>{
 const pg = new PGlite();
 try {
  await pg.exec(`create role authenticated; create role anon; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  const migration = (await readdir('supabase/migrations')).find(name=>name.endsWith('_hybrid_google_form_signup.sql'))!;
  for (const file of ['supabase/schema.sql','supabase/002_academy_pricing.sql','supabase/003_qr_registration.sql','supabase/004_personal_details_registration.sql','supabase/005_multiple_membership_registration.sql',`supabase/migrations/${migration}`,'supabase/migrations/20261128154134_registration_photo.sql']) await pg.exec(await readFile(file,'utf8'));
  const valid = {...details,formAnswers:{...details.formAnswers!,responses:Object.fromEntries(source.fields.filter(field=>field.required && field.options.length).map(field=>[field.id,field.options[0]]))}};
  valid.formAnswers.responses['1407106604.name']='Guardian Example';
  valid.formAnswers.responses['1407106604.phone']='0123456789';
  await pg.exec('set role anon');
  const options = await pg.query<{value:{hybridFormVersion:number}}>("select public.registration_options('dd') as value");
  assert.equal(options.rows[0].value.hybridFormVersion,1);
  const submit = (value:unknown) => pg.query("select public.submit_registration('dd',$1::jsonb)",[JSON.stringify(value)]);
  await assert.rejects(submit({...valid,formAnswers:undefined}),/Complete the Hybrid/);
  await assert.rejects(submit({...valid,formAnswers:{...valid.formAnswers,health:{}}}),/health background/);
  await assert.rejects(submit({...valid,formAnswers:{...valid.formAnswers,responses:{}}}),/emergency contact/);
  await assert.rejects(submit({...valid,formAnswers:{...valid.formAnswers,responses:{...valid.formAnswers.responses,'1873781823':'No'}}}),/acknowledgements/);
  await assert.rejects(submit({...valid,photo:undefined}),/photo/i);
  await assert.rejects(submit({...valid,photo:'https://example.com/photo.jpg'}),/photo/i);
  await assert.rejects(submit({...valid,photo:'data:image/jpeg;base64,/9j/AAAA'}),/photo/i);
  await assert.rejects(submit({...valid,photo:'data:image/jpeg;base64,'+'A'.repeat(140000)}),/photo/i);
  await submit(valid);
  await assert.rejects(pg.query('select "formAnswers" from registration_requests'),/permission denied/);
  await pg.exec('reset role');
  const rows = await pg.query<{formAnswers:unknown;photo:string}>('select "formAnswers",photo from registration_requests');
  assert.equal(rows.rows.length,1);
  assert.equal(rows.rows[0].photo,valid.photo);
  assert.deepEqual(rows.rows[0].formAnswers,valid.formAnswers);
  await pg.exec(`insert into auth.users values('00000000-0000-0000-0000-000000000001');insert into staff(id,name,email,role,"branchId") values('00000000-0000-0000-0000-000000000001','Reception','staff@example.com','STAFF','dd');grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;set role authenticated;set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';`);
  const pending = (await pg.query<{id:string}>('select id from registration_requests')).rows[0].id;
  const approved = await pg.query<{id:string}>(`select approve_registration_memberships($1,$2::jsonb) as id`,[pending,JSON.stringify([{planId:'hybrid-boxing',start:'2026-11-28',months:1,amount:0}])]);
  assert.equal((await pg.query<{photo:string}>('select photo from members where id=$1',[approved.rows[0].id])).rows[0].photo,valid.photo);
  await pg.exec('set role anon');
  await submit({...valid,name:'Second Member',phone:'0129997777',email:'second@example.com'});
  await pg.exec('set role authenticated');
  const second = (await pg.query<{id:string}>("select id from registration_requests where status='PENDING'")).rows[0].id;
  const legacy = await pg.query<{id:string}>(`select approve_registration($1,'hybrid-boxing','2026-11-28',0) as id`,[second]);
  assert.equal((await pg.query<{photo:string}>('select photo from members where id=$1',[legacy.rows[0].id])).rows[0].photo,valid.photo);

  const bsdBranchId = '00000000-0000-0000-0000-000000000002';
  await pg.exec('reset role');
  await pg.query("insert into public.branches(id,name,code) values ($1,'Hybrid BD','52200'),('bd','Fixture BSD','BD')", [bsdBranchId]);
  await pg.exec(await readFile('supabase/migrations/20261207100000_bsd_registration.sql','utf8'));
  await pg.exec('set role anon');
  const branchOptions = async (branch: string) => (await pg.query<{value: { hybridFormVersion: number; branch: { id: string }}}>('select public.registration_options($1) as value', [branch])).rows[0].value;
  assert.equal((await branchOptions('dd')).hybridFormVersion, 1);
  assert.deepEqual(await branchOptions('bsd'), await branchOptions('bd'));
  assert.deepEqual(await branchOptions('bsd'), await branchOptions('52200'));
  assert.equal((await branchOptions('bsd')).hybridFormVersion, 2);
  assert.equal((await branchOptions('bsd')).branch.id, bsdBranchId);
  const minorDob = (await pg.query<{dob:string}>("select ((now() at time zone 'Asia/Kuala_Lumpur') - interval '17 years')::date::text as dob")).rows[0].dob;
  const minor: RegistrationDetails = {
   ...valid,
   phone:'0125556666', dob:minorDob, ic:'Passport 123', notes:'Morning classes preferred',
   signature:[[[15,20],[40,45],[80,40]]],
   formAnswers:{
    ...valid.formAnswers, age: 42, medication:'Yes', medicationDetails:'Medication A', surgery:'No',
    responses:{...valid.formAnswers.responses,'1846661132':'Yes'},
   },
  };
  const bsdSubmit = (value: RegistrationDetails, branch = 'bsd') => pg.query('select public.submit_registration($1,$2::jsonb)', [branch, JSON.stringify(value)]);
  const reviseAnswers = (extra: Partial<NonNullable<RegistrationDetails['formAnswers']>>) => ({...minor, formAnswers:{...minor.formAnswers!,...extra}});
  await assert.rejects(bsdSubmit({...minor, ic:'\t \n'}), /IC or passport number/);
  await assert.rejects(bsdSubmit(reviseAnswers({medicationDetails:'   '})), /List the medication/);
  await assert.rejects(bsdSubmit(reviseAnswers({surgery:''})), /surgery or operation/);
  for (const key of ['1407106604.name', '1407106604.phone', '1846661132']) {
   await assert.rejects(bsdSubmit(reviseAnswers({responses:{...minor.formAnswers!.responses,[key]:''}})), /Parent\/Guardian/);
  }
  await assert.rejects(bsdSubmit({...minor, signature:[[[12,13],[12,13]]]}), /Draw your signature/);
  await assert.rejects(bsdSubmit({...minor, signature:[[[12,13],[600,181]]]}), /Draw your signature/);
  await bsdSubmit(minor);
  await bsdSubmit(minor, 'bd');
  const adult = {
   ...valid, phone: '0125557777', ic: 'Passport 456', signature: minor.signature,
   formAnswers: { ...valid.formAnswers, medication:'No', surgery:'Yes' },
  };
  await bsdSubmit(adult, '52200');
  await assert.rejects(pg.query('select signature from registration_requests'), /permission denied/);
  await pg.exec('reset role');
  const apps = (await pg.query<{notes:string; signature:RegistrationDetails['signature']; formAnswers:RegistrationDetails['formAnswers']}>('select notes,signature,"formAnswers" from registration_requests where "branchId"=$1 order by phone', [bsdBranchId])).rows;
  assert.equal(apps.length, 2);
  assert.equal(apps[0].formAnswers?.age, 17);
  assert.equal(apps[0].formAnswers?.medicationDetails, 'Medication A');
  assert.deepEqual(apps[0].signature, minor.signature);
  assert.equal(apps[0].notes, minor.notes);
  assert.equal((await pg.query('select id from registration_requests where "branchId"=\'dd\' and signature is null')).rows.length, 2);
 } finally { await pg.close(); }
});
