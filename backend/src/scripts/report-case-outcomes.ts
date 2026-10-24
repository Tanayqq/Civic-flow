import {prisma} from '../infrastructure/db';
export function citizenCaseMetrics(cases:any[],events:any[]){
 const byCase=new Map<string,any[]>();for(const e of events){if(!e.entity_id)continue;const list=byCase.get(e.entity_id)||[];list.push(e);byCase.set(e.entity_id,list);}
 let withOutcome=0,reportedFixed=0,followUpsReportedSent=0;const days:number[]=[];
 for(const c of cases){const history=byCase.get(c.id)||[];if(history.some(e=>['FIXED','PARTLY_FIXED','STILL_THERE'].includes(e.metadata?.outcome)))withOutcome++;
 const fixes=history.filter(e=>e.metadata?.outcome==='FIXED').sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime());if(fixes.length)reportedFixed++;
 followUpsReportedSent+=history.filter(e=>e.metadata?.outcome==='FOLLOW_UP_SENT').length;
 const filed=c.status_history?.filter((h:any)=>h.status==='FILED_BY_CITIZEN').map((h:any)=>new Date(h.timestamp).getTime()).filter(Number.isFinite).sort((a:number,b:number)=>a-b)[0];
 const first=fixes.find(e=>Number.isFinite(filed)&&new Date(e.created_at).getTime()>=filed);if(first)days.push((new Date(first.created_at).getTime()-filed)/86400000);
 }days.sort((a,b)=>a-b);const n=days.length;
 return {filedCases:cases.length,casesWithCitizenOutcome:withOutcome,casesEverReportedFixed:reportedFixed,followUpsReportedSent,medianDaysToFirstCitizenReportedFix:n?(days[Math.floor((n-1)/2)]+days[Math.floor(n/2)])/2:null,datedCasesInMedian:n,attribution:'Citizen-reported observations only; no claim CivicFlow caused a repair.'};
}
if(require.main===module){(async()=>{const cases=await prisma.complaint.findMany({where:{OR:[{status:{in:['FILED_BY_CITIZEN','OFFICIAL_REFERENCE_RECORDED']}},{status_history:{some:{status:'FILED_BY_CITIZEN'}}}]},select:{id:true,status_history:{select:{status:true,timestamp:true}}}});const events=cases.length?await prisma.auditLog.findMany({where:{entity:'complaint',entity_id:{in:cases.map(c=>c.id)},action:'citizen_follow_up'},select:{entity_id:true,metadata:true,created_at:true}}):[];console.log(JSON.stringify(citizenCaseMetrics(cases,events),null,2));})().catch(()=>{console.error('Could not read case metrics');process.exitCode=1;}).finally(()=>prisma.$disconnect());}
