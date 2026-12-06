'use client';
import { useState } from 'react';
import source from '@/lib/hybrid-google-form.json';
import { GUARDIAN_CONTACT, GUARDIAN_PERMISSION, HEALTH_QUESTIONS, MEDICATION_QUESTION, SURGERY_QUESTION } from '@/lib/registration';
import { today } from '@/lib/utils';

const names: Record<string, string> = {
 '835335530':'name', '1816972513':'dob', '1390327371':'age', '1034751384':'address',
 '260300504':'gender', '1298609699':'phone', '1264896309':'relationshipStatus',
 '1807771573':'healthDetails', '1170131668':'referral',
};
const healthIds = ['288193178','13163432','685185184','1043199006','1863285032','1060537411','1565434560'];
healthIds.forEach((id, index) => { names[id] = HEALTH_QUESTIONS[index][0]; });

export function HybridSignupQuestions({ bsd, age, onBirthDateChange }: { bsd: boolean; age: number | null; onBirthDateChange: (value: string) => void }) {
 const [other, setOther] = useState<Record<string, boolean>>({});
 const [medication, setMedication] = useState('');
 const minor = bsd && age !== null && age <= 17;
 return <div className="hybrid-signup-questions">
  <h3>Member details</h3>
  <label className="field">Email *<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
  {bsd && <label className="field">IC / Passport number *<input name="ic" type="text" maxLength={40} required/></label>}
  {source.fields.map(field => {
   const name = names[field.id] || `question.${field.id}`;
   const guardian = field.id === GUARDIAN_CONTACT || field.id === GUARDIAN_PERMISSION;
   if (guardian && bsd && !minor) return null;
   const required = field.required || (guardian && minor);
   if (bsd && name === 'age') return <label key={field.id} className="field">Age<input value={age ?? ''} type="number" readOnly placeholder="Calculated from your date of birth"/></label>;
   if (bsd && name === 'referral') return <div key={field.id}>
    <fieldset className="signup-question">
     <legend>{MEDICATION_QUESTION} *</legend>
     <div className="signup-options">{['Yes','No'].map(option => <label key={option}><input name="medication" type="radio" value={option} required onChange={() => setMedication(option)}/>{option}</label>)}</div>
     {medication === 'Yes' && <label className="field">List the medication you are taking *<textarea name="medicationDetails" rows={3} maxLength={1000} required/></label>}
    </fieldset>
    <fieldset className="signup-question">
     <legend>{SURGERY_QUESTION} *</legend>
     <div className="signup-options">{['Yes','No'].map(option => <label key={option}><input name="surgery" type="radio" value={option} required/>{option}</label>)}</div>
    </fieldset>
    {renderChoice()}
   </div>;
   if (field.type === 8) return <section key={field.id} className="signup-section"><h3>{field.label}</h3>{field.description && <div className="signup-rules">{field.description.split('\n').map((rule, index) => <p key={index}>{rule}</p>)}</div>}</section>;
   if (field.type === 2) return renderChoice();
   if (field.type === 3) {
    const emergency = field.id === '2011207499';
    return <fieldset key={field.id} className={guardian && bsd ? 'signup-question signup-guardian' : 'signup-question'}><legend>{guardian && bsd ? 'Parent/Guardian details are required for members aged 17 and under.' : field.label}{required && ' *'}</legend>
     {/* Retain the legacy response expected by the registration API. Contact details use text inputs. */}
     <input type="hidden" name={name} value={field.options[0]}/>
     <div className="form-grid"><label className="field">{emergency ? 'Emergency contact name' : 'Parent/Guardian name'}<input name={emergency ? 'emergencyName' : `question.${field.id}.name`} type="text" autoComplete="off" placeholder="Enter full name" maxLength={120} required={guardian && minor}/></label><label className="field">{emergency ? 'Emergency contact phone number' : 'Parent/Guardian phone number'}<input name={emergency ? 'emergencyPhone' : `question.${field.id}.phone`} type="tel" autoComplete="off" placeholder="Enter phone number" maxLength={30} required={required}/></label></div>
    </fieldset>;
   }
   const inputType = name === 'dob' ? 'date' : name === 'age' ? 'number' : name === 'phone' ? 'tel' : 'text';
   return <label key={field.id} className="field">{field.label}{required && ' *'}{field.type === 1 ? <textarea name={name} rows={3} maxLength={name === 'address' ? 500 : 1000} required={required}/> : <input name={name} type={inputType} min={name === 'age' ? 1 : name === 'dob' ? '1900-01-01' : undefined} max={name === 'age' ? 125 : name === 'dob' ? (bsd ? today() : new Date().toISOString().slice(0,10)) : undefined} maxLength={name === 'name' ? 120 : 250} required={required} onChange={bsd && name === 'dob' ? event => onBirthDateChange(event.target.value) : undefined}/>}</label>;

   function renderChoice() {
    return <fieldset key={field.id} className={guardian && bsd ? 'signup-question signup-guardian' : 'signup-question'}><legend>{field.label}{required && ' *'}</legend><div className="signup-options">{field.options.map(option => <label key={option}><input type="radio" name={name} value={option} required={required} onChange={() => setOther(values => ({...values, [name]:option === 'Other'}))}/>{option}</label>)}</div>{other[name] && <input aria-label={`${field.label} — Other`} name={name === 'referral' ? 'referralOther' : `question.${field.id}.other`} maxLength={250} required/>}</fieldset>;
   }
  })}
 </div>;
}
