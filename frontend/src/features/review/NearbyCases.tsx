import {useState,useEffect} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Card} from '../../components/ui/Card';
import {Button} from '../../components/ui/Button';
import {Badge} from '../../components/ui/Badge';
import {apiRequest} from '../../services/api';
import { contentLanguage } from '../../i18n/content-language';
import {SavedPhoto} from '../complaints/ComplaintDetailView';
export function NearbyCases({lat,lng,accuracy,excludeId}:{lat:number|null;lng:number|null;accuracy?:number;excludeId?:string}){
 const {t,i18n}=useTranslation(),[rows,setRows]=useState<any[]>([]),[dismissed,setDismissed]=useState(''),[loadedContext,setLoadedContext]=useState('');const context=JSON.stringify([lat,lng,accuracy,excludeId]);
 useEffect(()=>{setRows([]);if(lat===null||lng===null)return;const controller=new AbortController();apiRequest(`/complaints/nearby?lat=${lat}&lng=${lng}&accuracy=${Number.isFinite(accuracy)?accuracy:0}${excludeId?`&excludeId=${encodeURIComponent(excludeId)}`:''}`,{signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setRows(r.data.nearby||[]);setLoadedContext(context);}}).catch(()=>{});return()=>controller.abort();},[context]);
 const track=(event:string)=>{void apiRequest('/product-metrics',{method:'POST',body:JSON.stringify({event})}).catch(()=>{});};
 if(loadedContext!==context||!rows.length||dismissed===context)return null;
 return <Card><h2>{t('nearby.title')}</h2><p>{t('nearby.help')}</p>{rows.map(row=><div key={row.id} className="border rounded p-3 my-2"><p>{contentLanguage(i18n.language)==='kn'?row.name_kn:row.name_en} — {new Date(row.created_at).toLocaleDateString()}</p><Badge status={row.status}/>{row.evidence_id&&<SavedPhoto evidenceId={row.evidence_id}/>}<Link className="underline" to={`/complaints/${row.id}#followup-notes`} onClick={()=>track(['DRAFT','READY_TO_FILE'].includes(row.status)?'nearby_resume_draft':'nearby_follow_up')}>{t(['DRAFT','READY_TO_FILE'].includes(row.status)?'nearby.resume':'nearby.followUp')}</Link></div>)}<Button variant="secondary" onClick={()=>{track('nearby_continue');setDismissed(context);}}>{t('nearby.continue')}</Button></Card>;
}
