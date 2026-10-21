import { z } from 'zod';
import { prisma } from '../../infrastructure/db';
import { checkRecordErrors, reviewToday, channelEvidenceGates, channelEvidenceSnapshot } from '../../scripts/validate-seed-data';
import { answerSchema, buildRoutingContract, checkedAnswers, RoutingEvidence } from './routing-contract';

export const stationCodeSchema = z.string().trim().min(1).max(16).regex(/^[A-Z0-9][A-Z0-9 -]*$/);
export const stationSelectionSchema = z.object({stationCode:stationCodeSchema,confirmed:z.literal(true)}).strict();
export type StationSelection = z.infer<typeof stationSelectionSchema>;
export const intakeCriteriaSchema = z.object({country_code:z.string().regex(/^[A-Z]{2}$/),network:z.string().min(1).max(80),
  required_answers:answerSchema.min(1).refine(answers => new Set(answers.map(a=>a.questionId)).size === answers.length && answers.every(a=>a.value !== 'unsure')),
}).strict();
export const publicIntakeCriteriaSchema=z.object({required_answers:intakeCriteriaSchema.shape.required_answers,description_disallowed_characters:z.string().min(1).max(80).optional(),omit_map_url_from_description:z.boolean().optional()}).strict();
const validDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
};
export function currentReviewedRecord(record:any, expiryRequired=false, today=reviewToday()) {
  if (!record || record.verification_status !== 'VERIFIED' || !validDate(record.verification_date) ||
      checkRecordErrors('intake',record,'id',true).length) return false;
  try {const source=new URL(record.source);if(source.username || source.password)return false;} catch{return false;}
  if (expiryRequired || record.valid_until != null) return validDate(record.valid_until) && record.valid_until >= today && record.valid_until >= record.verification_date;
  return true;
}
export async function verifiedStation(code:string) {
  const station=await prisma.railwayStation.findUnique({where:{station_code:code}});
  return station?.active && station.country_code==='IN' && currentReviewedRecord(station,true) ? station : null;
}
export function requiresStation(checked:ReturnType<typeof checkedAnswers>) {
  return checked.answers.some(answer=>checked.questions.find(q=>q.id===answer.questionId)?.options.find(option=>option.value===answer.value)?.requires_station_confirmation);
}
const recordEvidence = (record_type:RoutingEvidence['record_type'],record_id:string,record:any):RoutingEvidence => ({
  ...channelEvidenceSnapshot(record),record_type,record_id,verification_status:record.verification_status,source:record.source,
  verification_date:record.verification_date,verified_by:record.verified_by,...(record.valid_until?{valid_until:record.valid_until}:{}),
});

export async function resolveStationIntake(issueType:string, checked:ReturnType<typeof checkedAnswers>, selection?:StationSelection) {
  if (!requiresStation(checked)) return null;
  const manual=(reason_code:string,evidence:RoutingEvidence[]=[])=>({status:200,body:{success:true,data:{
    ...buildRoutingContract('NEEDS_MANUAL_CHECK',evidence,checked),reason_code,station_selection_required:true,
    resolved:false,routing_confidence:'MANUAL_CHECK',is_unverified:false,authority:null,department:null,intake_organisation:null,channels:[],ward:null,local_body:null,
  }}});
  if (!selection || !stationSelectionSchema.safeParse(selection).success) return manual('STATION_CONFIRMATION_REQUIRED');
  const station=await verifiedStation(selection.stationCode);
  if (!station) return manual('STATION_NOT_VERIFIED');
  const stationEvidence=recordEvidence('station',station.station_code,station);
  const rules=await prisma.intakeRule.findMany({where:{issue_type:issueType,active:true,verification_status:'VERIFIED',channel:{method:'manual'}},
    include:{authority:true,channel:true},orderBy:{rule_id:'asc'},take:101});
  if (rules.length>=101)return manual('INTAKE_RULE_LIMIT',[stationEvidence]);
  if(rules.some(rule=>!intakeCriteriaSchema.safeParse(rule.criteria).success))return manual('INVALID_INTAKE_CONFIGURATION',[stationEvidence]);
  const matches=rules.flatMap(rule=>{
    const parsed=intakeCriteriaSchema.safeParse(rule.criteria);
    if (!parsed.success)return [];
    const criteria=parsed.data;
    if (criteria.country_code!==station.country_code || criteria.network!==station.network ||
        criteria.required_answers.length!==checked.answers.length ||
        !criteria.required_answers.every(required=>checked.answers.some(answer=>answer.questionId===required.questionId&&answer.value===required.value)))return [];
    return [{rule,criteria}];
  });
  if (matches.length!==1)return manual(matches.length?'MULTIPLE_INTAKE_RULES':'NO_VERIFIED_INTAKE_SCOPE',[stationEvidence]);
  const {rule,criteria}=matches[0];const channel=rule.channel;
  const evidence=[stationEvidence,recordEvidence('rule',rule.rule_id,rule),recordEvidence('intake_scope',rule.rule_id,rule),
    recordEvidence('authority',rule.authority_id,rule.authority),recordEvidence('channel',rule.channel_id,channel)];
  if (!channelEvidenceGates(rule).intakeScope || !channelEvidenceGates(channel).intakeScope || !currentReviewedRecord(rule,true) || !currentReviewedRecord(rule.authority) || !currentReviewedRecord(channel) || rule.authority.authority_id!==rule.authority_id ||
      channel.authority_id!==rule.authority_id || channel.channel_id!==rule.channel_id || !channel.active || channel.method!=='manual' ||
      !Array.isArray(channel.supported_issue_types) || !channel.supported_issue_types.includes(issueType)) return manual('INTAKE_EVIDENCE_INVALID',evidence);
  try {const url=new URL(channel.endpoint_ref);if(url.protocol!=='https:'||url.username||url.password)return manual('INTAKE_CHANNEL_INVALID',evidence);}catch{return manual('INTAKE_CHANNEL_INVALID',evidence);}
  const contract=buildRoutingContract('OFFICIAL_INTAKE_CHANNEL',evidence,checked,criteria.required_answers);
  if (contract.resolution_type!=='OFFICIAL_INTAKE_CHANNEL')return manual('INTAKE_EVIDENCE_INVALID',evidence);
  return {status:200,body:{success:true,data:{...contract,reason_code:'VERIFIED_INTAKE_SCOPE',station_selection_required:true,
    resolved:true,routing_confidence:'MANUAL_CHECK',is_unverified:false,authority:null,department:null,
    intake_organisation:{id:rule.authority.authority_id,name:rule.authority.name},
    station:{station_code:station.station_code,name:station.name,country_code:station.country_code,network:station.network},
    channels:[channel],ward:null,local_body:null,
  }}};
}
