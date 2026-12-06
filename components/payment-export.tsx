'use client';
import {useState} from 'react';
import {Download,FileSpreadsheet,FileText} from 'lucide-react';
import type {Database,Payment} from '@/types';
import {supabase} from '@/lib/supabase';
import {today} from '@/lib/utils';
import {WorkspaceDialog} from './workspace-dialog';

export function PaymentExportButtons({db,payments,branch,notify}:{db:Database;payments:Payment[];branch:string;notify:(message:string)=>void}){
 const [busy,setBusy]=useState<'xlsx'|'pdf'|null>(null);
 const [requested,setRequested]=useState<'xlsx'|'pdf'|null>(null);
 const [error,setError]=useState('');
 async function download(format:'xlsx'|'pdf',password:string){
  if(busy)return;setBusy(format);
  setError('');
  try{
   if(!supabase)throw new Error('Database unavailable.');
   const access=await supabase.rpc('verify_reports_password',{report_password:password,for_export:true});
   if(access.error)throw new Error('Download security is unavailable. Please try again.');
   if(access.data!==true)throw new Error('Access denied. An admin and the Reports password are required.');
   const {buildPaymentExport,createPaymentWorkbook}=await import('@/lib/payment-export');
   const generated=today(),scope=branch==='all'?'All branches':db.branches.find(b=>b.id===branch)?.name||branch;
   const data=buildPaymentExport(db,payments,scope,generated);
   const filename=`hybrid-payments-${branch.replace(/[^a-z0-9-]/gi,'-')}-${generated}`;
   if(format==='xlsx'){
    const XLSX=await import('xlsx');XLSX.writeFile(createPaymentWorkbook(data),`${filename}.xlsx`);
   }else{
    const [{createPaymentLedgerPdf},{loadInvoiceFonts}]=await Promise.all([import('@/lib/payment-ledger-pdf'),import('@/lib/invoice-pdf')]);
    await createPaymentLedgerPdf(data,await loadInvoiceFonts()).save(`${filename}.pdf`,{returnPromise:true});
   }
   notify(`${format==='xlsx'?'Excel':'PDF'} payment ledger downloaded.`);
   setRequested(null);
  }catch(cause){setError(cause instanceof Error?cause.message:'Could not download payment records.');}finally{setBusy(null);}
 }
 function request(format:'xlsx'|'pdf'){setError('');setRequested(format);}
 return <>
  <button className="secondary" disabled={!!busy||!payments.length} onClick={()=>request('xlsx')}><FileSpreadsheet size={16}/>Download Excel</button>
  <button className="secondary" disabled={!!busy||!payments.length} onClick={()=>request('pdf')}><FileText size={16}/>Download PDF<Download size={14}/></button>
  {requested&&<WorkspaceDialog title={`Download ${requested==='xlsx'?'Excel':'PDF'}`} label="Download payment ledger" busy={!!busy} onClose={()=>setRequested(null)}>
   <form onSubmit={event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const password=String(new FormData(form).get('password')||'');
    form.reset();
    void download(requested,password);
   }}>
    <label className="field">Reports password<input name="password" type="password" autoComplete="off" required disabled={!!busy}/></label>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={!!busy}>{busy?'Preparing download…':'Confirm download'}</button>
   </form>
  </WorkspaceDialog>}
 </>;
}
