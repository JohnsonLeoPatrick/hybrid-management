'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react';
import { HEALTH_QUESTIONS, isBsdRegistration, registrationAge, validateHybridRegistration } from '@/lib/registration';
import { registrationOptions, submitRegistration } from '@/services/onboarding';
import { prepareRegistrationPhoto } from '@/lib/registration-photo';
import { HybridSignupQuestions } from './hybrid-signup-questions';
import { RegistrationSignatureField } from './registration-signature';
import type { RegistrationDetails, RegistrationOptions, RegistrationSignature } from '@/types/onboarding';

const detailFields = ['name', 'phone', 'email', 'ic', 'dob', 'gender', 'address', 'emergencyName', 'emergencyPhone', 'notes', 'company'] as const;

export default function PublicRegistration({ branchCode }: { branchCode: string }) {
 const bsd = isBsdRegistration(branchCode);
 const [photo, setPhoto] = useState(''), [photoBusy, setPhotoBusy] = useState(false), [photoError, setPhotoError] = useState('');
 const [birthDate, setBirthDate] = useState('');
 const [signature, setSignature] = useState<RegistrationSignature>([]);
 const [options, setOptions] = useState<RegistrationOptions | null>(null);
 const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false);
 const age = bsd ? registrationAge(birthDate) : null;

 useEffect(() => {
  let active = true;
  registrationOptions(branchCode).then(data => { if (active) setOptions(data); })
   .catch(cause => { if (active) setError(cause.message); })
   .finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, [branchCode]);

 async function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setError('');
  const data = new FormData(event.currentTarget);
  const text = (key: string) => String(data.get(key) || '').trim();
  const details = {
   ...Object.fromEntries(detailFields.map(key => [key, text(key)])) as Record<typeof detailFields[number], string>,
   photo,
   consent: data.get('consent') === 'on',
   signature: bsd ? signature : undefined,
   formAnswers: {
    age: bsd ? registrationAge(text('dob')) ?? -1 : Number(data.get('age')),
    relationshipStatus: text('relationshipStatus'),
    health: Object.fromEntries(HEALTH_QUESTIONS.map(([key]) => [key, text(key)])),
    healthDetails: text('healthDetails'),
    referral: text('referral'),
    referralOther: text('referralOther'),
    responses: Object.fromEntries(Array.from(data.entries()).filter(([key]) => key.startsWith('question.')).map(([key, value]) => [key.slice(9), String(value).trim()])),
    ...(bsd ? { medication: text('medication'), medicationDetails: text('medicationDetails'), surgery: text('surgery') } : {}),
   },
  } satisfies RegistrationDetails;
  const invalid = validateHybridRegistration(details, bsd);
  if (invalid) {
   setError(invalid);
   return;
  }

  setBusy(true);
  try {
   if (options?.hybridFormVersion !== (bsd ? 2 : 1)) throw new Error('The membership application is being updated. Please speak to reception.');
   await submitRegistration(branchCode, details);
   setDone(true);
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : 'Could not save your details. Please try again.');
  } finally {
   setBusy(false);
  }
 }

 return <main className="public-registration"><div className="join-shell">
  <a href={`/join/${encodeURIComponent(branchCode)}`} className="brand">
   {bsd ? <img className="signup-logo" src="/hybrid-logo.png" width={144} height={144} alt="Hybrid Combative Academy & Gym"/> : <><div className="brand-mark">H<span>/</span></div><span>HYBRID<small>COMBATIVE ACADEMY & GYM</small></span></>}
  </a>
  {loading ? <section className="panel join-card"><p>Getting your registration ready…</p></section> : done ? <section className="panel join-card join-success">
   <CheckCircle2 size={58}/>
   {bsd ? <h1>Welcome to Hybrid Gym</h1> : <><div className="eyebrow">WELCOME TO HYBRID</div><h1>Details received.</h1></>}
   <p>Your personal details have been sent to reception. Staff will select your classes and set up each membership with you.</p>
   <div className="renewal-preview">{options?.branch.name}</div>
   <p className="hint">{bsd ? 'Your membership starts after payment is made at the gym counter.' : 'No payment has been taken through this form. Membership starts after staff approval.'}</p>
  </section> : <section className="panel join-card">
   <div className="eyebrow">{options?.branch.name || 'HYBRID ACADEMY'} · NEW MEMBERS</div>
   <h1>HYBRID GYM MEMBERSHIP APPLICATION</h1>
   <p>Complete your member details, health background screening, and rules and regulations. Payment is made at reception.</p>
   {options && <form onSubmit={handleSubmit}>
    <fieldset className="signup-question">
     <legend>Your photo (required)</legend>
     <label className="field">Upload a clear photo of yourself<input name="photoFile" type="file" accept="image/jpeg,image/png,image/webp" required disabled={busy || photoBusy} aria-describedby="photo-help" onChange={async event => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      setPhoto('');
      setPhotoError('');
      if (!file) return;
      setPhotoBusy(true);
      try {
       setPhoto(await prepareRegistrationPhoto(file));
      } catch (cause) {
       input.value = '';
       setPhotoError(cause instanceof Error ? cause.message : 'Could not prepare your photo. Please try again.');
      } finally {
       setPhotoBusy(false);
      }
     }}/></label>
     <p id="photo-help" className="hint">Choose a JPG, PNG or WebP photo, up to 10 MB, with your face clearly visible. Your photo is saved with your membership for staff to identify you.</p>
     {photoError && <p className="error" role="alert">{photoError}</p>}
     {photoBusy && <p role="status">Preparing your photo...</p>}
     {photo && <img className="registration-photo" src={photo} alt="Your selected photo" width={160} height={160}/>}
    </fieldset>
    <HybridSignupQuestions bsd={bsd} age={age} onBirthDateChange={setBirthDate}/>
    {bsd && <label className="field">Notes or Remarks<textarea name="notes" rows={3} maxLength={1000}/></label>}
    <label className="honeypot" aria-hidden="true">Company<input name="company" tabIndex={-1} autoComplete="off"/></label>
    <label className="consent"><input name="consent" type="checkbox" required/><span>I agree to Hybrid using these details to manage my registration and contact me about my membership. Submitting records my arrival for reception.</span></label>
    <p className="privacy-note"><ShieldCheck size={15}/> {bsd ? 'Your details are visible to authorised Hybrid Gym staff' : 'Your details are visible to authorized academy staff.'}</p>
    {bsd && <RegistrationSignatureField value={signature} onChange={setSignature}/>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary full" disabled={busy || photoBusy}>{busy ? 'Saving your details…' : 'Submit application'}<ArrowRight size={17}/></button>
    <p className="hint">For new members. Existing members should check in with reception.</p>
   </form>}
   {!options && error && <p className="error" role="alert">Registration is unavailable right now. Please speak to reception.</p>}
  </section>}
  <p className="join-footer">Hybrid Combative Academy & Gym</p>
 </div></main>;
}
