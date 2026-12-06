'use client';
import { useId, useState, type ReactNode } from 'react';
import { ArrowRight, Clock3, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export function SectionAccessGate({unlocked, refresh, children, section}: {
 unlocked:boolean; refresh:()=>Promise<void>; children:ReactNode; section:'Reports'|'Staff';
}) {
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [visible,setVisible]=useState(false);
 const fieldId=useId();
 const staff=section==='Staff';
 if(unlocked)return <>{children}</>;
 return <div className="payment-access-stage"><section className="payment-access-card" aria-labelledby={`${fieldId}-title`}>
  <div className="payment-access-top"><span className="payment-access-symbol"><LockKeyhole size={26} aria-hidden="true"/></span><span className="payment-access-status"><span/>Protected section</span></div>
  <div className="payment-access-heading"><p className="payment-access-eyebrow">{staff?'STAFF ADMINISTRATION':'ACADEMY REPORTS'}</p><h2 id={`${fieldId}-title`}>{staff?'Confirm access to Staff':'Unlock Reports'}</h2><p>Enter the {section} password to continue.</p></div>
  <form onSubmit={async event=>{
   event.preventDefault();setBusy(true);setError('');
   const form=event.currentTarget;
   const password=String(new FormData(form).get('password')||'');form.reset();
   try {
    if(!supabase)throw new Error('Database unavailable.');
    const result=staff
     ? await supabase.rpc('unlock_staff',{account_password:password})
     : await supabase.rpc('verify_reports_password',{report_password:password,for_export:false});
    if(result.error)throw new Error(`${section} security is unavailable. Please contact an administrator.`);
    if(result.data!==true)throw new Error(`Access denied. Check your ${section} password. After five failures, wait 15 minutes.`);
    await refresh();
   }catch(cause){setError(cause instanceof Error?cause.message:`Could not unlock ${section}.`);}
   finally{setBusy(false);}
  }}>
   <label className="payment-access-label" htmlFor={fieldId}>{section} password</label>
   <div className="payment-access-input"><LockKeyhole size={18} aria-hidden="true"/><input id={fieldId} name="password" type={visible?'text':'password'} autoComplete="off" placeholder={`Enter the ${section} password`} required disabled={busy} aria-invalid={!!error} aria-describedby={error?`${fieldId}-error`:undefined}/><button type="button" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
   {error&&<p id={`${fieldId}-error`} role="alert" className="payment-access-error">{error}</p>}
   <button className="primary payment-access-submit" disabled={busy}><span>{busy?'Verifying access…':`Unlock ${section}`}</span><ArrowRight size={18} aria-hidden="true"/></button>
  </form>
  <div className="payment-access-footer"><span><ShieldCheck size={16} aria-hidden="true"/>{staff?'Super admins only':'Admins only'}</span><span><Clock3 size={16} aria-hidden="true"/>Locks after 15 minutes</span></div>
 </section></div>;
}

export function ReportsPasswordAdmin() {
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <details><summary>Reports and ledger downloads</summary>
  <p>Set the password admins use to open Reports and download payment ledgers. Changing it locks all Reports sessions.</p>
  <form onSubmit={async event=>{
   event.preventDefault();setBusy(true);setMessage('');
   const form=event.currentTarget;
   const password=String(new FormData(form).get('password')||'');
   try{
    if(!supabase)throw new Error('Database unavailable.');
    const {error}=await supabase.rpc('set_reports_password',{report_password:password});
    if(error)throw new Error(error.message);
    form.reset();setMessage('Reports password saved.');
   }catch(cause){setMessage(cause instanceof Error?cause.message:'Could not save the Reports password.');}
   finally{setBusy(false);}
  }}>
   <label className="field">New Reports password<input name="password" type="password" autoComplete="new-password" minLength={7} maxLength={72} required disabled={busy}/></label>
   <button className="secondary" disabled={busy}>Save Reports password</button>
  </form><p role="status">{message}</p>
 </details>;
}
