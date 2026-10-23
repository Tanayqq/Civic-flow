import React,{useState,useRef} from 'react';
import {useTranslation} from 'react-i18next';
import {Card} from '../../components/ui/Card';
import {Button} from '../../components/ui/Button';
import {apiRequest} from '../../services/api';
import {prepareImageForUpload} from '../../services/image-processor';
import {uploadComplaintEvidence,EvidenceUploadCheckpoint} from '../../services/evidence-upload';
export function FollowUp({complaint,onSaved}:{complaint:any;onSaved:()=>Promise<void>}){
 const {t}=useTranslation();const [outcome,setOutcome]=useState('STILL_THERE'),[notes,setNotes]=useState(''),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[remind,setRemind]=useState(Boolean(complaint.followup_reminder_opt_in));
 const fileInput=useRef<HTMLInputElement>(null);
 const key=useRef(''),checkpoint=useRef<EvidenceUploadCheckpoint>();
 const history=complaint.follow_ups||[];
 const pack=[t('followup.packTitle'),`${t('followup.civicRef')}: ${complaint.civicflow_id}`,`${t('detail.officialRef')}: ${complaint.official_reference||t('followup.noReference')}`,complaint.description,complaint.location_address||'',...history.map((h:any)=>`${new Date(h.created_at).toLocaleString()} — ${t('followup.'+h.metadata.outcome)} (${t('detail.statusCitizen')})
${h.metadata.notes||''}${h.metadata.evidenceId?'\n'+t('followup.photoRecorded'):''}`),t('followup.request')].join('\n\n');
 const save=async()=>{setBusy(true);setError(false);try{key.current ||= crypto.randomUUID();let evidenceId:string|undefined;
 if(file){const prepared=await prepareImageForUpload(file);const photo=await uploadComplaintEvidence(complaint.id,{image:prepared.base64,isLiveCaptured:false,locationSource:'unknown'},{checkpoint:checkpoint.current,onCheckpoint:c=>{checkpoint.current=c;}});evidenceId=photo.id;}
 await apiRequest(`/complaints/${encodeURIComponent(complaint.id)}/follow-ups`,{method:'POST',headers:{'Idempotency-Key':key.current},body:JSON.stringify({outcome,notes,reminderOptIn:remind,...(evidenceId?{evidenceId}:{})})});await onSaved();key.current='';checkpoint.current=undefined;setFile(null);if(fileInput.current)fileInput.current.value='';setNotes('');
 }catch{setError(true);}finally{setBusy(false);}};
 const changed=()=>{key.current='';};
 return <Card className="space-y-3"><h2>{t('followup.title')}</h2><p>{t('followup.help')}</p><label>{t('followup.outcome')}<select aria-label={t('followup.outcome')} disabled={busy} value={outcome} onChange={e=>{setOutcome(e.target.value);changed();}}>{['STILL_THERE','PARTLY_FIXED','FIXED'].map(v=><option key={v} value={v}>{t('followup.'+v)}</option>)}</select></label><label className="block">{t('followup.notes')}<textarea aria-label={t('followup.notes')} maxLength={2000} disabled={busy} value={notes} onChange={e=>{setNotes(e.target.value);changed();}} className="w-full border p-2"/></label><label className="block">{t('followup.photo')}<input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);checkpoint.current=undefined;changed();}}/></label><p>{t('followup.photoHelp')}</p><label className="block"><input type="checkbox" disabled={busy} checked={remind} onChange={e=>{setRemind(e.target.checked);changed();}}/>{t('followup.remind')}</label><Button disabled={busy} onClick={()=>void save()}>{t(busy?'common.loading':'followup.save')}</Button>{error&&<p role="alert">{t('followup.error')}</p>}
 <h3>{t('followup.history')}</h3>{history.map((h:any)=><p key={h.id}>{new Date(h.created_at).toLocaleString()} — {t('followup.'+h.metadata.outcome)} ({t('detail.statusCitizen')}) — {h.metadata.notes}</p>)}
 <label className="block">{t('followup.packTitle')}<textarea readOnly value={pack} rows={8} className="w-full border p-2" onFocus={e=>e.target.select()}/></label><Button variant="secondary" onClick={()=>{const u=URL.createObjectURL(new Blob([pack],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='CivicFlow-follow-up.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}}>{t('followup.download')}</Button></Card>;
}
