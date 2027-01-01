import {prisma} from '../../infrastructure/db';
// The citizen told us they filed it. This is never proof that an office received it.
export const hasCitizenFiled=(c:{status:string;status_history:{status:string}[]})=>
 ['FILED_BY_CITIZEN','OFFICIAL_REFERENCE_RECORDED'].includes(c.status)||c.status_history.some(h=>h.status==='FILED_BY_CITIZEN');
export function nextCaseStep(c:any,events:any[]){
 const latest=[...events].reverse().find(e=>e.metadata?.outcome!=='FOLLOW_UP_SENT')?.metadata?.outcome;
 if(latest==='CLOSED')return 'closed';
 if(latest==='FIXED')return 'looksFixed';
 if(latest==='NOT_OURS')return 'notOurs';
 if(!c.official_reference?.trim())return 'addReference';
 if(latest==='STILL_THERE'||latest==='PARTLY_FIXED')return 'stillThere';
 return 'checkReference';
}
export async function caseSupport(c:any){
 const [events,shares,landmarkEvent]=await Promise.all([
  prisma.auditLog.findMany({where:{entity:'complaint',entity_id:c.id,user_id:c.user_id,action:'citizen_follow_up'},orderBy:[{created_at:'asc'},{id:'asc'}]}),
  prisma.auditLog.findMany({where:{entity:'community_share',entity_id:c.id,user_id:c.user_id,action:'share_live',created_at:{gt:new Date(Date.now()-30*86400000)}},select:{id:true}}),
  prisma.auditLog.findFirst({where:{entity:'complaint',entity_id:c.id,user_id:c.user_id,action:'landmark_changed'},orderBy:{created_at:'desc'}}),
 ]);
 const observations=shares.length?await prisma.auditLog.findMany({where:{entity:'community_observation',entity_id:{in:shares.map(s=>s.id)},user_id:{not:c.user_id}},select:{user_id:true,metadata:true,created_at:true},orderBy:{created_at:'asc'}}):[];
 // One current answer per account, even if an earlier link was replaced.
 const latest=new Map(observations.filter(o=>o.user_id).map(o=>[o.user_id,o]));
 const counts={OBSERVED:0,APPEARS_FIXED:0,CANNOT_CONFIRM:0};let updatedAt:string|null=null;
 for(const o of latest.values()){const answer=(o.metadata as any)?.answer;if(answer in counts){counts[answer as keyof typeof counts]++;if(!updatedAt||o.created_at.toISOString()>updatedAt)updatedAt=o.created_at.toISOString();}}
 return {landmark_added_later:Boolean((landmarkEvent?.metadata as any)?.addedLater),follow_ups:events,case_next_step:nextCaseStep(c,events),community_support:{counts,updatedAt}};
}
export function followUpText(c:any,support:Awaited<ReturnType<typeof caseSupport>>,lang:'en'|'kn',includeSupport=false){
 const t=(en:string,kn:string)=>lang==='kn'?kn:en;
 const filed=c.status_history?.filter((h:any)=>h.status==='FILED_BY_CITIZEN').sort((a:any,b:any)=>new Date(a.timestamp).getTime()-new Date(b.timestamp).getTime())[0];
 const outcomes:Record<string,string>={FIXED:t('Looks fixed','ಸರಿಯಾದಂತೆ ಕಾಣುತ್ತದೆ'),PARTLY_FIXED:t('Partly fixed','ಭಾಗಶಃ ಸರಿಯಾಗಿದೆ'),STILL_THERE:t('Still there','ಇನ್ನೂ ಇದೆ'),NOT_OURS:t('Office said this is not theirs','ಕಚೇರಿ ಇದು ತಮ್ಮ ವ್ಯಾಪ್ತಿಯಲ್ಲಿಲ್ಲ ಎಂದಿದೆ'),CHECKED:t('Official system checked / reply recorded','ಅಧಿಕೃತ ವ್ಯವಸ್ಥೆ ಪರಿಶೀಲಿಸಿದ್ದು / ಉತ್ತರ ದಾಖಲಿಸಿದ್ದು'),CLOSED:t('Personal case closed','ವೈಯಕ್ತಿಕ ದಾಖಲೆ ಮುಚ್ಚಿದ್ದು'),FOLLOW_UP_SENT:t('Follow-up sent','ನಂತರದ ಮಾಹಿತಿ ಕಳುಹಿಸಿದ್ದು')};
 const lines=[t('Follow-up request — citizen-reported information','ನಂತರದ ಪರಿಶೀಲನೆ ವಿನಂತಿ — ನಾಗರಿಕರು ತಿಳಿಸಿದ ಮಾಹಿತಿ'),`CivicFlow: ${c.civicflow_id}`,`${t('Official reference (reported by you)','ಅಧಿಕೃತ ಉಲ್ಲೇಖ (ನೀವು ತಿಳಿಸಿದ್ದು)')}: ${c.official_reference||t('Not recorded','ದಾಖಲಾಗಿಲ್ಲ')}`,`${t('Filing recorded in CivicFlow (reported by you)','CivicFlow ಯಲ್ಲಿ ಸಲ್ಲಿಕೆ ದಾಖಲಿಸಿದ್ದು (ನೀವು ತಿಳಿಸಿದ್ದು)')}: ${filed?new Date(filed.timestamp).toISOString():t('Not recorded','ದಾಖಲಾಗಿಲ್ಲ')}`,`${t('Original complaint','ಮೂಲ ದೂರು')}: ${c.description}`,`${t('Location (reported by you)','ಸ್ಥಳ (ನೀವು ತಿಳಿಸಿದ್ದು)')}: ${c.location_address||`${c.location_lat}, ${c.location_lng}`}`];
 if(c.landmark)lines.push(`${t('Landmark (citizen-written)','ಗುರುತು ಸ್ಥಳ (ನಾಗರಿಕರು ಬರೆದದ್ದು)')}${support.landmark_added_later?t(' — added later',' — ನಂತರ ಸೇರಿಸಿದ್ದು'):''}: ${c.landmark}`);
 for(const e of support.follow_ups){const m=e.metadata as any;lines.push(`${e.created_at.toISOString()} — ${outcomes[m.outcome]||t('Citizen update','ನಾಗರಿಕರ ಮಾಹಿತಿ')} (${t('reported by you','ನೀವು ತಿಳಿಸಿದ್ದು')})\n${m.notes||''}${m.office?`\n${t('Office','ಕಚೇರಿ')}: ${m.office}; ${t('Reply date','ಉತ್ತರ ದಿನಾಂಕ')}: ${m.replyDate}`:''}`);}
 for(const [i,photo] of (c.evidence||[]).entries())lines.push(`${t('Photo','ಚಿತ್ರ')} ${i+1}: ${t('received by CivicFlow','CivicFlow ಸ್ವೀಕರಿಸಿದ್ದು')} ${new Date(photo.server_received_at||photo.created_at).toISOString()}; ${photo.is_live_captured?t('Captured in-app; capture details reported by you','ಆಪ್‌ನಲ್ಲಿ ತೆಗೆದದ್ದು; ವಿವರಗಳು ನೀವು ತಿಳಿಸಿದ್ದು'):t('Imported; capture time and location unverified','ಆಮದು; ತೆಗೆದ ಸಮಯ ಮತ್ತು ಸ್ಥಳ ಪರಿಶೀಲಿಸಿಲ್ಲ')}. SHA-256: ${photo.server_sha256}. ${t('Attach separately.','ಪ್ರತ್ಯೇಕವಾಗಿ ಲಗತ್ತಿಸಿ.')}`);
 if(includeSupport&&support.community_support.updatedAt){const v=support.community_support;lines.push(`${t('Supporting observations reported by other CivicFlow users, not verified','ಇತರ CivicFlow ಬಳಕೆದಾರರು ತಿಳಿಸಿದ ಬೆಂಬಲ ಮಾಹಿತಿ; ಪರಿಶೀಲಿಸಿಲ್ಲ')}: ${t('observed','ಗಮನಿಸಿದ್ದು')} ${v.counts.OBSERVED}; ${t('appears fixed','ಸರಿಯಾದಂತೆ ಕಾಣುವುದು')} ${v.counts.APPEARS_FIXED}; ${t('cannot confirm','ದೃಢಪಡಿಸಲಾಗದು')} ${v.counts.CANNOT_CONFIRM}. ${t('Latest recorded','ಕೊನೆಯ ದಾಖಲೆ')}: ${v.updatedAt}.`);}
 lines.push(t('Please review the original reference and the dated updates and advise the current position. CivicFlow has not submitted this message. Citizen observations do not establish maintenance responsibility or official resolution.','ಮೂಲ ಉಲ್ಲೇಖ ಮತ್ತು ದಿನಾಂಕದ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ ತಿಳಿಸಿ. CivicFlow ಈ ಸಂದೇಶವನ್ನು ಸಲ್ಲಿಸಿಲ್ಲ. ನಾಗರಿಕರ ಮಾಹಿತಿ ನಿರ್ವಹಣಾ ಜವಾಬ್ದಾರಿ ಅಥವಾ ಅಧಿಕೃತ ಪರಿಹಾರವನ್ನು ದೃಢಪಡಿಸುವುದಿಲ್ಲ.'));
 return lines.join('\n\n').replace(/\\n/g,'\n');
}
