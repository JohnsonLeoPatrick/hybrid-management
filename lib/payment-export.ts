import { displayMemberId } from './member-numbers';
import * as XLSX from 'xlsx';
import type {Database,Payment} from '@/types';
import { sumMoney } from './money';

const receiptOrder=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const columns=['Member','Member ID','Membership','Amount (RM)','Payment date','Method','Reference','Status','Receipt number','Notes','Payment ID','Membership ID','Cash amount (RM)','Online amount (RM)'];

function comparePayments(a:Payment,b:Payment){
 if(a.receiptNumber&&b.receiptNumber)return receiptOrder.compare(a.receiptNumber,b.receiptNumber)||b.date.localeCompare(a.date);
 if(a.receiptNumber)return -1;
 if(b.receiptNumber)return 1;
 return b.date.localeCompare(a.date);
}

export function buildPaymentExport(db:Database,payments:Payment[],branch:string,generated:string){
 const rows=payments.slice().sort(comparePayments).map(p=>{
  const member=db.members.find(m=>m.id===p.memberId);
  const membership=db.memberships.find(m=>m.id===p.membershipId);
  if(!Number.isFinite(p.amount)||p.amount<0)throw new Error('A payment has an invalid amount. Check the ledger before exporting.');
  return {'Member':member?.name||p.customerName||'Walk-in customer','Member ID':member ? displayMemberId(member) : p.memberId,'Membership':p.items?.map(item=>`${item.description} x ${item.quantity}`).join(', ')||db.plans.find(plan=>plan.id===membership?.planId)?.name||'Archived plan','Amount (RM)':p.amount,'Payment date':p.date,'Method':p.method,'Reference':p.reference,'Status':p.status,'Receipt number':p.receiptNumber||'','Notes':[p.notes,p.voidReason?`${p.status.toUpperCase()}: ${p.voidReason}; ${p.voidedAt}; ${p.voidedBy}`:''].filter(Boolean).join(' · '),'Payment ID':p.id,'Membership ID':p.membershipId,'Cash amount (RM)':p.cashAmount??null,'Online amount (RM)':p.onlineAmount??null};
 });
 return {branch,generated,rows,total:sumMoney(rows.filter(row=>!['Void','Refunded'].includes(row.Status)).map(row=>row['Amount (RM)']))};
}
export type PaymentExport=ReturnType<typeof buildPaymentExport>;
export function createPaymentWorkbook(data:PaymentExport){
 const book=XLSX.utils.book_new();
 const sheet=XLSX.utils.aoa_to_sheet([
  ['HYBRID COMBATIVE ACADEMY & GYM'],['Payment ledger'],['Branch',data.branch],
  ['Generated',data.generated],['Payment records',data.rows.length,'Total recorded (RM)',data.total],[],
 ]);
 XLSX.utils.sheet_add_json(sheet,data.rows,{origin:'A7',header:columns.slice()});
 sheet['!cols']=[28,21,30,18,18,23,30,16,24,45,40,40,20,21].map(wch=>({wch}));
 sheet['!merges']=[XLSX.utils.decode_range('A1:N1'),XLSX.utils.decode_range('A2:N2')];
 sheet['!autofilter']={ref:`A7:N${Math.max(7,data.rows.length+7)}`};
 const currency='"RM" #,##0.00';
 sheet.D5.z=currency;
 for(let i=0;i<data.rows.length;i++){
  for(const column of ['D','M','N']){
   const cell=sheet[`${column}${i+8}`];
   if(cell?.t==='n')cell.z=currency;
  }
 }
 XLSX.utils.book_append_sheet(book,sheet,'Payments');
 return book;
}
