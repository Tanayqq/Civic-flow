import {caseSupport,followUpText,hasCitizenFiled} from './case-guidance';
import crypto from 'crypto';
import { isDeepStrictEqual } from 'util';
import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { prisma } from '../../infrastructure/db';
import { storageProvider, verifyMagicBytes, MAX_FILE_SIZE_BYTES } from '../../infrastructure/providers/storage.provider';
import { isCalendarDate, reviewToday, channelEvidenceErrors, channelEvidenceGates } from '../../scripts/validate-seed-data';
import { resolveRoutingData } from '../authority/authority.controller';
import { publicIntakeCriteriaSchema } from '../authority/station-intake';
import { checkedAnswers } from '../authority/routing-contract';

export function actionableChannel(c:any):boolean {
  if(!channelEvidenceGates(c).identity)return false;
  try {
    const u=new URL(c.endpoint_ref);if(u.username||u.password)return false;
    // WhatsApp is a chat number, not a web page: the wa.me number must equal the number shown on the checked official page.
    if(c.method==='whatsapp')return /^https:\/\/wa\.me\/[0-9]{10,15}$/.test(c.endpoint_ref)&&String(c.helpline_displayed??'').replace(/\D/g,'')===c.endpoint_ref.slice(14);
    if(['official_intake','manual','web','portal','web_form','mobile_app'].includes(c.method))return u.protocol==='https:'&&!u.search&&!u.hash&&u.href===new URL(c.official_url_checked).href;
    if(c.method==='phone')return /^tel:\+?[0-9]{3,15}$/.test(c.endpoint_ref)&&c.helpline_displayed?.replace(/[\s()-]/g,'')===c.endpoint_ref.slice(4);
    if(c.method==='email')return /^mailto:[^\s?&#]+@[^\s?&#]+$/.test(c.endpoint_ref);
  }catch{}return false;
}
async function isFinalized(e:any):Promise<boolean>{
  try{const b=await storageProvider.getFileBuffer(e.file_path);return b.length>0&&b.length<=MAX_FILE_SIZE_BYTES&&b.length===e.file_size&&verifyMagicBytes(b,e.mime_type)&&crypto.createHash('sha256').update(b).digest('hex')===e.server_sha256;}catch{return false;}
}
/** The saved photos whose stored bytes still match their record, in order. Three at a time: each can be 5 MB in memory. */
export async function finalizedPhotos<T>(items:T[]):Promise<T[]>{
  const ok:T[]=[];
  for(let i=0;i<items.length;i+=3){const group=items.slice(i,i+3),checks=await Promise.all(group.map(isFinalized));ok.push(...group.filter((_,n)=>checks[n]));}
  return ok;
}
export async function finalizedEvidence(items:any[]):Promise<boolean>{
  return items.length>0&&(await finalizedPhotos(items)).length===items.length;
}
// directory_region of country-wide portals; every other value is a local place name.
export const NATIONAL_REGION='India';
export function buildAssistedPackage(c:any,channel:any|null,route:any,lang:'en'|'kn'='en',citizenChoice=false){
  const t=(en:string,kn:string)=>lang==='kn'?kn:en;
  const gates=channelEvidenceGates(channel);
  const category=(gates.intakeScope&&channel?.exact_category_label) || (lang==='kn'?c.category.name_kn:c.category.name_en);
  const coords=`${c.location_lat}, ${c.location_lng}`;
  const facts=[`${t('Subject: Request to inspect and address the reported issue','ವಿಷಯ: ವರದಿಯಾದ ಸಮಸ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಕ್ರಮ ಕೈಗೊಳ್ಳಲು ವಿನಂತಿ')}`,
    `${t(gates.intakeScope&&channel?.exact_category_label?'Official category':'CivicFlow classification',gates.intakeScope&&channel?.exact_category_label?'ಅಧಿಕೃತ ವರ್ಗ':'CivicFlow ವರ್ಗೀಕರಣ')}: ${category}`,
    `${t('Description provided by citizen','ನಾಗರಿಕರ ವಿವರಣೆ (ನಾಗರಿಕರು ತಿಳಿಸಿದ್ದು)')}: ${c.description}`,
    `${t('Location (confirmed by citizen)','ಸ್ಥಳ (ನಾಗರಿಕರು ದೃಢಪಡಿಸಿದ್ದು)')}: ${c.location_address||coords}`,
    `${t('Coordinates','ನಿರ್ದೇಶಾಂಕಗಳು')}: ${coords}`,
    `${t('Map','ನಕ್ಷೆ')}: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`];
  if(c.landmark)facts.push(`${t('Landmark (citizen-written)','ಗುರುತು ಸ್ಥಳ (ನಾಗರಿಕರು ಬರೆದದ್ದು)')}${c.landmark_added_later?t(' — added later',' — ನಂತರ ಸೇರಿಸಿದ್ದು'):''}: ${c.landmark}`);
  const photo=c.evidence?.[0];
  if(photo?.is_live_captured&&photo.captured_at)facts.push(`${t('In-app capture time','ಅಪ್ಲಿಕೇಶನ್‌ನಲ್ಲಿ ತೆಗೆದ ಸಮಯ')}: ${new Date(photo.captured_at).toISOString()}`);
  else facts.push(t('Imported photo; original capture time is not verified.','ಆಮದು ಮಾಡಿದ ಚಿತ್ರ; ಮೂಲ ಚಿತ್ರ ತೆಗೆದ ಸಮಯ ಪರಿಶೀಲಿಸಿಲ್ಲ.'));
  if(photo?.gps_accuracy!=null&&Number.isFinite(photo.gps_accuracy))facts.push(`${t('Recorded GPS accuracy (not confirmed issue accuracy)','ದಾಖಲಾದ GPS ನಿಖರತೆ (ಸಮಸ್ಯೆಯ ಸ್ಥಳದ ನಿಖರತೆ ದೃಢಪಡಿಸಿಲ್ಲ)')}: ${photo.gps_accuracy} m`);
  for(const a of Array.isArray(c.routing_answers)?c.routing_answers:[])if(a.question?.[lang]&&a.answer?.[lang])facts.push(`${a.question[lang]}: ${a.answer[lang]} (${t('reported by citizen','ನಾಗರಿಕರು ತಿಳಿಸಿದ್ದು')})`);
  facts.push(t('Please inspect the reported location, assess the issue and take appropriate action. If it falls outside the receiving office’s remit, please advise the appropriate complaint channel.','ವರದಿಯಾದ ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಿ, ಸಮಸ್ಯೆಯನ್ನು ಮೌಲ್ಯಮಾಪನ ಮಾಡಿ ಸೂಕ್ತ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ. ಇದು ಸ್ವೀಕರಿಸುವ ಕಚೇರಿಯ ವ್ಯಾಪ್ತಿಗೆ ಬಾರದಿದ್ದರೆ, ಸೂಕ್ತ ದೂರು ಮಾರ್ಗವನ್ನು ತಿಳಿಸಿ.'));
  facts.push(`CivicFlow ${t('reference','ಉಲ್ಲೇಖ')}: ${c.civicflow_id}`);
  facts.push(photo && c.evidence_finalized!==false ? t('Photo available; the citizen will attach it to the official complaint.','ಚಿತ್ರ ಲಭ್ಯವಿದೆ; ನಾಗರಿಕರು ಅದನ್ನು ಅಧಿಕೃತ ದೂರಿಗೆ ಲಗತ್ತಿಸಬೇಕು.') : t('No finalized photo available; photo saving must be completed before filing.','ಪೂರ್ಣವಾಗಿ ಉಳಿಸಿದ ಚಿತ್ರ ಲಭ್ಯವಿಲ್ಲ; ದೂರು ಸಲ್ಲಿಸುವ ಮೊದಲು ಚಿತ್ರ ಉಳಿಸುವುದನ್ನು ಪೂರ್ಣಗೊಳಿಸಬೇಕು.'));
  if(citizenChoice)facts.push(t('Channel chosen by citizen; responsibility and intake scope are not confirmed by CivicFlow.','ನಾಗರಿಕರು ಆಯ್ಕೆ ಮಾಡಿದ ಮಾರ್ಗ; ಜವಾಬ್ದಾರಿ ಮತ್ತು ಸ್ವೀಕೃತಿ ವ್ಯಾಪ್ತಿಯನ್ನು CivicFlow ದೃಢಪಡಿಸಿಲ್ಲ.'));
  else if(gates.intakeScope&&route?.resolution_type==='OFFICIAL_INTAKE_CHANNEL')facts.push(t('Official intake channel; specific maintenance owner is not confirmed.','ಅಧಿಕೃತ ದೂರು ಸ್ವೀಕೃತಿ ಮಾರ್ಗ; ನಿರ್ದಿಷ್ಟ ನಿರ್ವಹಣಾ ಸಂಸ್ಥೆ ದೃಢಪಟ್ಟಿಲ್ಲ.'));
  const fullText=facts.join('\n\n'),maxChars=Number.isInteger(channel?.max_chars)&&channel.max_chars>0?channel.max_chars:null;
  // Never silently discard confirmed facts to fit a small official limit.
  let shortText:string|null=fullText;
  if(maxChars && [...fullText].length>maxChars){
    const prefix=t('Citizen description (abbreviated; review full text)','ನಾಗರಿಕರ ವಿವರಣೆ (ಸಂಕ್ಷಿಪ್ತ; ಪೂರ್ಣ ಪಠ್ಯ ಪರಿಶೀಲಿಸಿ)')+': ';
    const remaining=facts.filter((_,i)=>i!==2).join('\n\n');
    const available=maxChars-[...remaining].length-[...prefix].length-3;
    shortText=available>=40 ? [...facts.slice(0,2),prefix+[...c.description].slice(0,available).join('')+'…',...facts.slice(3)].join('\n\n') : null;
  }
  const restrictions=route?.description_disallowed_characters;
  const formText=typeof restrictions==='string' ? [...facts.filter((_,index)=>!route.omit_map_url_from_description || index!==5).join('\n\n')].map(char=>restrictions.includes(char)?' ':char).join('') : null;
  const resolutionType=gates.ownership&&route?.resolution_type==='CONFIRMED_AUTHORITY'?'CONFIRMED_AUTHORITY':gates.intakeScope&&route?.resolution_type==='OFFICIAL_INTAKE_CHANNEL'?'OFFICIAL_INTAKE_CHANNEL':'NEEDS_MANUAL_CHECK';
  const canOpen=Boolean(channel&&actionableChannel(channel)&&shortText!==null);
  // Observed form labels guide preparation, never authority decisions.
  const localDirectory=channel?.authority?.type==='CIVIC_INTAKE_DIRECTORY'&&channel.directory_region!==NATIONAL_REGION;
  const useGuide=canOpen && citizenChoice && localDirectory;
  const address=typeof c.location_address==='string'&&!/\bnull\b/i.test(c.location_address)?c.location_address:'';
  // Other web portals get one copy button per common form field; phone, WhatsApp and email need none.
  const webPortal=canOpen && !useGuide && ['official_intake','manual','web','portal','web_form','mobile_app'].includes(channel?.method) && !localDirectory;
  const place=String(c.landmark||address||'').trim();
  const filingFields=useGuide ? [
    {label:t('Description','ವಿವರಣೆ'),value:String(c.description||'')},
    {label:t('Grievance address','ಸಮಸ್ಯೆಯ ವಿಳಾಸ'),value:address},
    {label:t('Latitude','ಅಕ್ಷಾಂಶ'),value:Number.isFinite(c.location_lat)?String(c.location_lat):''},
    {label:t('Longitude','ರೇಖಾಂಶ'),value:Number.isFinite(c.location_lng)?String(c.location_lng):''}
  ].filter(field=>field.value.trim()) : webPortal ? [
    {label:t('Subject','ವಿಷಯ'),value:[...`${category}${place?` – ${place}`:''}`].slice(0,150).join('')},
    {label:t('Description','ವಿವರಣೆ'),value:formText||shortText||''},
    {label:t('Address','ವಿಳಾಸ'),value:address},
    {label:t('Landmark','ಗುರುತು ಸ್ಥಳ'),value:String(c.landmark||'')}
  ].filter(field=>field.value.trim()) : [];
  return {complaintId:c.id,civicflowId:c.civicflow_id,category,description:c.description,locationAddress:c.location_address,
    authorityName:resolutionType==='NEEDS_MANUAL_CHECK'?'':route?.authority?.name||route?.intake_organisation?.name||'',channelName:channel?.authority?.name||'',
    channelId:channel?.channel_id??null,method:channel?.method??null,channelVerified:canOpen,canOpen,citizenChoice,
    identityStatus:channel?.identity_status||'UNVERIFIED',intakeScopeStatus:channel?.intake_scope_status||'UNVERIFIED',ownershipStatus:channel?.ownership_status||'UNVERIFIED',demoData:gates.demoData||c.category?.verification_status==='SAMPLE',resolutionType:citizenChoice?'NEEDS_MANUAL_CHECK':resolutionType,channelUrl:canOpen?channel.endpoint_ref:null,channelEndpoint:canOpen?channel.endpoint_ref:'',
    filingFields,filingGuidance:useGuide?channel[lang==='kn'?'instructions_kn':'instructions_en']:null,
    fullText,formText,preparedTextToCopy:formText||fullText,shortText,shortTextFitsLimit:shortText!==null,maxChars,
    instructions:[channel?.[lang==='kn'?'instructions_kn':'instructions_en']||t('Copy the text, open the official channel, review its requirements, attach the photo and submit there. Nothing has been filed by CivicFlow.','ಪಠ್ಯ ನಕಲಿಸಿ, ಅಧಿಕೃತ ಮಾರ್ಗ ತೆರೆದು, ಅದರ ಅವಶ್ಯಕತೆ ಪರಿಶೀಲಿಸಿ, ಚಿತ್ರ ಲಗತ್ತಿಸಿ ಅಲ್ಲಿ ಸಲ್ಲಿಸಿ. CivicFlow ಮೂಲಕ ಏನನ್ನೂ ಸಲ್ಲಿಸಿಲ್ಲ.')],
    photo:photo&&c.evidence_finalized!==false?{evidenceId:photo.id,mimeType:photo.mime_type,filename:`${c.civicflow_id}.${photo.mime_type==='image/png'?'png':photo.mime_type==='image/webp'?'webp':'jpg'}`}:null};
}
const optionsSchema=z.object({purpose:z.enum(['initial','follow_up']).default('initial'),includeSupport:z.enum(['true','false']).default('false'),directoryRegion:z.string().trim().min(1).max(100).optional(),channelId:z.string().trim().min(1).max(200).optional(),lang:z.enum(['en','kn']).default('en')});
const openedSchema=optionsSchema.extend({channelId:z.string().trim().min(1).max(200),consent:z.literal(true),reminderOptIn:z.boolean().optional()}).strict();
// The route for the saved pin and answers; anything unexpected stays a manual check.
async function resolveSavedRoute(complaint:any){
  let route:any={resolution_type:'NEEDS_MANUAL_CHECK'},canonicalAnswers:any[]=[];
  try{const saved=Array.isArray(complaint.routing_answers)?complaint.routing_answers as any[]:[];
    const answers=checkedAnswers(complaint.category.routing_questions,saved.map(a=>({questionId:a.questionId,value:a.value})));
    if(isDeepStrictEqual(saved,answers.snapshots)){canonicalAnswers=answers.answers;const r=await resolveRoutingData(complaint.location_lat,complaint.location_lng,complaint.category.code,answers.answers,true,complaint.station_code&&complaint.station_confirmation?{stationCode:complaint.station_code,confirmed:true}:undefined);if(r.status===200&&r.body.data?.resolved&&!r.body.data?.is_unverified)route=r.body.data;}
  }catch{/* Resolution failure must never become verified ownership. */}
  return {route,canonicalAnswers};
}
async function context(id:string,userId:string,channelId?:string,lang:'en'|'kn'='en',directoryRegion?:string,purpose:'initial'|'follow_up'='initial',includeSupport=false){
  const complaint=await prisma.complaint.findFirst({where:{id,user_id:userId},include:{category:true,evidence:true,status_history:true}});if(!complaint)return null;
  if(process.env.NODE_ENV==='production'&&complaint.category.verification_status==='SAMPLE')return null;
  // None of these needs another's result, so they run together.
  const [channelRows,verifiedPhotos,landmarkEvent,resolved]=await Promise.all([
    prisma.submissionChannel.findMany({where:{active:true,identity_status:'VERIFIED',...(process.env.NODE_ENV==='production'?{verification_status:{not:'SAMPLE'}}:{}),supported_issue_types:{array_contains:[complaint.category.code]}},include:{authority:true},orderBy:{channel_id:'asc'},take:200}),
    finalizedPhotos(complaint.evidence),
    prisma.auditLog.findFirst({where:{entity:'complaint',entity_id:complaint.id,user_id:userId,action:'landmark_changed'},orderBy:{created_at:'desc'}}),
    resolveSavedRoute(complaint),
  ]);
  const {route:savedRoute,canonicalAnswers}=resolved;let route:any=savedRoute;
  const availableChannels=channelRows.filter(c=>actionableChannel(c)&&Array.isArray(c.supported_issue_types)&&c.supported_issue_types.includes(complaint.category.code));
  const directoryRegions=[...new Set(availableChannels.map(c=>c.directory_region).filter((r):r is string=>Boolean(r)))].sort((a,b)=>Number(a===NATIONAL_REGION)-Number(b===NATIONAL_REGION)||a.localeCompare(b));
  // Explicit citizen-reported geography; never infer a municipal boundary from nearby coordinates.
  const channels=availableChannels.filter(c=>(c.authority.type!=='CIVIC_INTAKE_DIRECTORY'||Boolean(c.directory_region))&&(!c.directory_region||c.directory_region===directoryRegion));
  // Premises-only official intake is a directory handoff, not category or asset ownership verification.
  const intakeChannels=channels.filter(c=>c.method==='official_intake');
  const rules=intakeChannels.length ? await prisma.intakeRule.findMany({where:{issue_type:complaint.category.code,active:true,channel_id:{in:intakeChannels.map(c=>c.channel_id)}}}) : [];
  const matchingRules=rules.filter(rule=>{const parsed=publicIntakeCriteriaSchema.safeParse(rule.criteria);return channelEvidenceErrors(rule,false).length===0&&rule.active&&rule.valid_until!=null&&isCalendarDate(rule.date_checked)&&rule.date_checked<=reviewToday()&&rule.valid_until>=reviewToday()&&parsed.success&&parsed.data.required_answers.every(required=>canonicalAnswers.some(answer=>answer.questionId===required.questionId&&answer.value===required.value))&&intakeChannels.some(c=>c.channel_id===rule.channel_id&&c.authority_id===rule.authority_id);});
  // Without a premises match, an identity-verified entry can only be an explicit citizen choice; no automatic scope or ownership inference.
  if(matchingRules.length===1){const rule=matchingRules[0],intake=channels.find(c=>c.channel_id===rule.channel_id)!;route={...publicIntakeCriteriaSchema.parse(rule.criteria),resolution_type:channelEvidenceGates(rule).intakeScope&&channelEvidenceGates(intake).intakeScope?'OFFICIAL_INTAKE_CHANNEL':'NEEDS_MANUAL_CHECK',intake_organisation:intake.authority,channels:[intake],evidence:[{record_type:'rule',record_id:rule.rule_id,source:rule.source,verification_date:rule.verification_date,verified_by:rule.verified_by,verification_status:rule.verification_status,citizen_answers:canonicalAnswers,scope:'official_system_only; category selected by citizen on official site; ownership unconfirmed'}]};}
  const previous=complaint.routing_evidence as any,selectedId=channelId||previous?.citizen_choice?.channel_id||previous?.channel_id;
  const channel=channels.find(c=>c.channel_id===selectedId)||(!selectedId&&route.resolution_type!=='NEEDS_MANUAL_CHECK'?channels.find(c=>route.channels?.some((r:any)=>r.channel_id===c.channel_id)):null)||null;
  const citizenChoice=Boolean(channel&&(route.resolution_type==='NEEDS_MANUAL_CHECK'||!route.channels?.some((c:any)=>c.channel_id===channel.channel_id)));
  const photoFinalized=complaint.evidence.length>0&&verifiedPhotos.length===complaint.evidence.length;
  const handoffPackage=buildAssistedPackage({...complaint,landmark_added_later:Boolean((landmarkEvent?.metadata as any)?.addedLater),evidence_finalized:photoFinalized},channel,route,lang,citizenChoice);
  if(!complaint.category.active || !Number.isFinite(complaint.location_lat) || Math.abs(complaint.location_lat)>90 ||
      !Number.isFinite(complaint.location_lng) || Math.abs(complaint.location_lng)>180 || !photoFinalized) {
    handoffPackage.canOpen=false; handoffPackage.channelUrl=null; handoffPackage.channelEndpoint='';
  }
  if(purpose==='follow_up'){
    const text=followUpText({...complaint,evidence:verifiedPhotos},await caseSupport(complaint),lang,includeSupport);
    handoffPackage.instructions=[lang==='kn'?'ನಿಮ್ಮ ಮೂಲ ಉಲ್ಲೇಖದೊಂದಿಗೆ ಅಧಿಕೃತ ವ್ಯವಸ್ಥೆ ಪರಿಶೀಲಿಸಿ. ಅಲ್ಲಿ ಉತ್ತರ ಅಥವಾ ನಂತರದ ಮಾಹಿತಿ ನೀಡುವ ಆಯ್ಕೆ ಇದ್ದರೆ ಅದರ ಸೂಚನೆ ಅನುಸರಿಸಿ. ಇಲ್ಲದಿದ್ದರೆ ಈ ಸಾರಾಂಶ ಉಳಿಸಿಕೊಳ್ಳಿ; CivicFlow ನಂತರದ ಕ್ರಮ ಅಥವಾ ಮೇಲ್ಮನವಿ ಮಾರ್ಗ ಪರಿಶೀಲಿಸಿಲ್ಲ. ಈ ಪಠ್ಯ ಕಳುಹಿಸಲು ಮಾತ್ರ ನಕಲಿ ದೂರು ರಚಿಸಬೇಡಿ.':'Check the official system using your original reference. Use its reply or follow-up option only if one is provided. Otherwise keep this pack; CivicFlow has not verified a follow-up or escalation route. Do not create a duplicate complaint just to send this text.'];
    handoffPackage.fullText=text;handoffPackage.formText=null;handoffPackage.preparedTextToCopy=text;handoffPackage.filingFields=[];
    // No truncation without a recorded limit; preserve every saved fact if a limit is too small.
    const fits=!handoffPackage.maxChars||[...text].length<=handoffPackage.maxChars;
    handoffPackage.shortText=fits?text:null;handoffPackage.shortTextFitsLimit=fits;
    const filed=hasCitizenFiled(complaint);
    handoffPackage.canOpen=Boolean(channel&&actionableChannel(channel)&&complaint.category.active&&Number.isFinite(complaint.location_lat)&&Math.abs(complaint.location_lat)<=90&&Number.isFinite(complaint.location_lng)&&Math.abs(complaint.location_lng)<=180&&fits&&filed&&complaint.official_reference?.trim());
    if(handoffPackage.canOpen){handoffPackage.channelUrl=channel!.endpoint_ref;handoffPackage.channelEndpoint=channel!.endpoint_ref;}
    if(!handoffPackage.canOpen){handoffPackage.channelUrl=null;handoffPackage.channelEndpoint='';}
  }
  return {complaint,route,channel,citizenChoice,handoffPackage,directoryRegions,channels:channels.map(c=>({channelId:c.channel_id,name:c.authority.name,method:c.method,identityStatus:c.identity_status,intakeScopeStatus:c.intake_scope_status,ownershipStatus:c.ownership_status,demoData:channelEvidenceGates(c).demoData,citizenChoice:!route.channels?.some((r:any)=>r.channel_id===c.channel_id)}))};
}
export async function getAssistedHandoff(req:AuthenticatedRequest,res:Response,next:NextFunction){try{const q=optionsSchema.parse(req.query),c=await context(req.params.id,req.user!.userId,q.channelId,q.lang,q.directoryRegion,q.purpose,q.includeSupport==='true');if(!c)return res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Complaint not found'}});const opened=c.channel?await prisma.auditLog.findFirst({where:{user_id:req.user!.userId,entity:'complaint',entity_id:c.complaint.id,action:q.purpose==='follow_up'?'follow_up_opened':'handoff_opened',metadata:{path:['channel_id'],equals:c.channel.channel_id}}}):null;return res.json({success:true,data:{handoffPackage:c.handoffPackage,channels:c.channels,directoryRegions:c.directoryRegions,complaintStatus:c.complaint.status,handoffOpened:Boolean(opened),officialReference:c.complaint.official_reference,reminderOptIn:c.complaint.followup_reminder_opt_in,followupDueAt:c.complaint.followup_due_at}});}catch(e){return next(e);}}
export async function recordHandoffOpened(req:AuthenticatedRequest,res:Response,next:NextFunction){try{
  const q=openedSchema.parse(req.body),key=z.string().trim().min(1).max(200).parse(req.get('Idempotency-Key'));
  const eventId=crypto.createHash('sha256').update(JSON.stringify([req.user!.userId,req.params.id,key])).digest('hex');
  const c=await context(req.params.id,req.user!.userId,q.channelId,q.lang,q.directoryRegion,q.purpose,q.includeSupport==='true');if(!c)return res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Complaint not found'}});
  const {complaint,channel,route,citizenChoice,handoffPackage}=c;
  if(!channel||!handoffPackage.canOpen)return res.status(409).json({success:false,error:{code:'CHANNEL_NOT_VERIFIED',message:'No currently verified channel is selected'}});
  const requestHash=crypto.createHash('sha256').update(JSON.stringify([q.channelId,q.lang,q.reminderOptIn??null,...(q.directoryRegion?[q.directoryRegion]:[]),...(q.purpose==='follow_up'?['follow_up',q.includeSupport]:[])])).digest('hex');
  const previous=await prisma.auditLog.findUnique({where:{id:eventId}});
  if(previous&&((previous.metadata as any)?.channel_id!==channel.channel_id || (previous.metadata as any)?.request_hash!==requestHash))return res.status(409).json({success:false,error:{code:'IDEMPOTENCY_CONFLICT',message:'This key belongs to a different channel'}});
  if(previous)return res.json({success:true,data:{complaint,handoffPackage,idempotent_replay:true}});
  if(q.purpose==='follow_up'){
    await prisma.auditLog.create({data:{id:eventId,user_id:req.user!.userId,action:'follow_up_opened',entity:'complaint',entity_id:complaint.id,metadata:{channel_id:channel.channel_id,request_hash:requestHash,purpose:'follow_up',scope_confirmed:false}}});
    return res.json({success:true,data:{complaint,handoffPackage}});
  }
  if(!['DRAFT','READY_TO_FILE'].includes(complaint.status))return res.status(409).json({success:false,error:{code:'INVALID_COMPLAINT_STATE',message:'This complaint cannot start a handoff'}});
  if(!complaint.category.active||!Number.isFinite(complaint.location_lat)||Math.abs(complaint.location_lat)>90||!Number.isFinite(complaint.location_lng)||Math.abs(complaint.location_lng)>180||!(await finalizedEvidence(complaint.evidence)))return res.status(409).json({success:false,error:{code:'EVIDENCE_NOT_FINALIZED',message:'Confirm location and finalize the photo before opening a filing channel'}});
  const snapshot:any={resolution_type:handoffPackage.resolutionType,identity_status:channel.identity_status,intake_scope_status:channel.intake_scope_status,ownership_status:channel.ownership_status,date_checked:channel.date_checked,reviewer:channel.reviewer,evidence_ref:channel.evidence_ref,channel_id:channel.channel_id,evidence:route.evidence||[],...(citizenChoice?{citizen_choice:{channel_id:channel.channel_id,source:'citizen_reported',scope_confirmed:false,...(channel.directory_region?{directory_region:channel.directory_region,geography_source:'citizen_reported'}:{})}}:{}),channel_source:channel.official_url_checked,channel_verification_date:channel.date_checked};
  const updated=await prisma.$transaction(async tx=>{const result=await tx.complaint.update({where:{id:complaint.id,user_id:req.user!.userId,status:complaint.status},data:{status:'READY_TO_FILE',routing_evidence:snapshot,
    ...((citizenChoice||channel.method==='official_intake')?{routing_confidence:'MANUAL_CHECK',ward_id:null,local_body_id:null,ward_source:'unknown'}:{}),
    ...(q.reminderOptIn===undefined?{}:{followup_reminder_opt_in:q.reminderOptIn,followup_due_at:q.reminderOptIn?new Date(Date.now()+7*86400000):null}),
    ...(complaint.status==='DRAFT'?{status_history:{create:{status:'READY_TO_FILE',source:'citizen_reported',is_verified:false,notes:'Assisted handoff prepared; opening attempt is not proof of filing.'}}}:{})}});
    await tx.auditLog.create({data:{id:eventId,user_id:req.user!.userId,action:'handoff_opened',entity:'complaint',entity_id:complaint.id,metadata:{channel_id:channel.channel_id,citizen_choice:citizenChoice,request_hash:requestHash}}});return result;});
  return res.json({success:true,data:{complaint:updated,handoffPackage}});
}catch(e:any){if(e?.code==='P2002'||e?.code==='P2025')return res.status(409).json({success:false,error:{code:'HANDOFF_RETRY',message:'Opening is already being recorded; retry with the same key'}});return next(e);}}
export async function reportHandoffLinkProblem(req:AuthenticatedRequest,res:Response,next:NextFunction){try{
  const {channelId}=z.object({channelId:z.string().min(1).max(200)}).strict().parse(req.body),key=z.string().min(1).max(200).parse(req.get('Idempotency-Key'));
  const complaint=await prisma.complaint.findFirst({where:{id:req.params.id,user_id:req.user!.userId},include:{category:true}});if(!complaint)return res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Complaint not found'}});
  const channel=await prisma.submissionChannel.findUnique({where:{channel_id:channelId},include:{authority:true}});
  const savedChannel=(complaint.routing_evidence as any)?.channel_id;
  const eligible=channel && actionableChannel(channel) && Array.isArray(channel.supported_issue_types) && channel.supported_issue_types.includes(complaint.category.code);
  if(!channel || (!eligible && savedChannel!==channelId))return res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Channel not found'}});
  const id=crypto.createHash('sha256').update(JSON.stringify(['link_problem',req.user!.userId,complaint.id,key])).digest('hex');
  let recorded; try { recorded=await prisma.auditLog.upsert({where:{id},create:{id,user_id:req.user!.userId,action:'handoff_link_problem',entity:'complaint',entity_id:complaint.id,metadata:{channel_id:channelId}},update:{}}); } catch(e:any) { if(e?.code!=='P2002')throw e; recorded=await prisma.auditLog.findUniqueOrThrow({where:{id}}); }
  if((recorded.metadata as any)?.channel_id!==channelId)return res.status(409).json({success:false,error:{code:'IDEMPOTENCY_CONFLICT',message:'This key belongs to a different channel'}});
  return res.json({success:true,data:{recorded:true}});
}catch(e){return next(e);}}
