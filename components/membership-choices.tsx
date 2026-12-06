import type { Plan } from '@/types';
import type { MembershipSelection } from '@/lib/memberships';
import { membershipExpiry, money, today } from '@/lib/utils';
import { durationPrice, sumMoney } from '@/lib/money';
import { SplitPaymentFields } from './split-payment-fields';

export function MembershipChoices({plans,value,onChange,disabled=false,split=false}:{plans:Plan[];value:MembershipSelection[];onChange:(value:MembershipSelection[])=>void;disabled?:boolean;split?:boolean}){
 let total:string;
 try {total=money(sumMoney(value.map(row=>row.amount)));} catch {total='Check amounts (maximum 2 decimals)';}
 function update(planId:string,change:Partial<MembershipSelection>){onChange(value.map(row=>row.planId===planId?{...row,...change}:row))}
 return <fieldset className="membership-choices" disabled={disabled}><legend>Choose gym or class memberships</legend><p className="hint">Select one or more. Each membership keeps its own start date, expiry and payment.</p>
 {plans.map(plan=>{const row=value.find(s=>s.planId===plan.id);return <div className={'membership-choice'+(row?' selected':'')} key={plan.id}>
  <label className="membership-choice-label"><input type="checkbox" checked={!!row} onChange={event=>onChange(event.target.checked?[...value,{planId:plan.id,start:today(),months:plan.months,amount:plan.price}]:value.filter(s=>s.planId!==plan.id))}/><span><b>{plan.name}</b><small>{money(plan.price)} / {plan.months===1?'month':`${plan.months} months`}</small></span></label>
  {row&&<div className="membership-choice-details"><p className="hint">{plan.description} {plan.classes.length > 0 ? 'Included classes are enrolled automatically.' : 'No class enrollment is included.'}</p><div className="form-grid">
   <label className="field">Start date<input type="date" min={today()} value={row.start} onChange={e=>update(plan.id,{start:e.target.value})} required/></label>
   <label className="field">Duration (months)<input type="number" min="1" step="1" value={Number.isNaN(row.months)?'':row.months} onChange={e=>{const months=e.target.valueAsNumber;let amount=NaN;try{amount=durationPrice(plan.price,plan.months,months)}catch{}update(plan.id,{months,amount})}} required/></label>
   <label className="field">Amount collected (RM)<input type="number" min="0" step="0.01" value={Number.isNaN(row.amount)?'':row.amount} onChange={e=>update(plan.id,{amount:e.target.valueAsNumber})} required/></label>
   {split&&row.amount>0&&<SplitPaymentFields cash={row.cash||''} online={row.online||''} onCashChange={cash=>update(plan.id,{cash})} onOnlineChange={online=>update(plan.id,{online})}/>}
  </div>{row.start&&Number.isInteger(row.months)&&row.months>0&&<p className="renewal-preview">Expires {membershipExpiry(row.start,row.months)}</p>}</div>}
 </div>})}
 {!plans.length&&<p className="error">Create an active plan for this branch before registering a membership.</p>}
 <p className="renewal-preview">{value.length} selected / Total entered: <b>{total}</b></p>
 <p className="hint">Paid and Partial amounts count as collected. Pending and Overdue do not. Enter only the amount received for Partial payments; record any later collection as a new payment.</p>
 </fieldset>;
}
