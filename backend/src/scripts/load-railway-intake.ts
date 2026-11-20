import fs from 'fs';
import {actionableChannel} from '../modules/complaint/assisted-handoff';
import path from 'path';
import { z } from 'zod';
import { prisma } from '../infrastructure/db';
import { checkRecordErrors, channelEvidenceGates } from './validate-seed-data';
import { currentReviewedRecord, publicIntakeCriteriaSchema, intakeCriteriaSchema, stationCodeSchema } from '../modules/authority/station-intake';

const text=z.string().trim().min(1);
const provenance={verification_status:z.enum(['SAMPLE','UNVERIFIED','VERIFIED']),source:text,verification_date:text,verified_by:text};
const status=z.enum(['UNVERIFIED','VERIFIED','CONFLICTING','NOT_ESTABLISHED']).default('UNVERIFIED');
const evidence={identity_status:status,intake_scope_status:status,ownership_status:status,
  official_url_checked:text.nullable().optional(),page_loaded_ok:z.boolean().default(false),coverage_statement:text.nullable().optional(),ownership_statement:text.nullable().optional(),
  helpline_displayed:text.nullable().optional(),date_checked:text.nullable().optional(),reviewer:text.nullable().optional(),notes:text.nullable().optional()};
const catalogSchema=z.object({version:z.literal(1),
  authorities:z.array(z.object({authority_id:text,name:text,type:text,official_website:text,contact_ref:text,...provenance}).strict()),
  channels:z.array(z.object({channel_id:text,authority_id:text,method:z.enum(['manual','official_intake','whatsapp']),endpoint_ref:text,supported_issue_types:z.array(text),
    active:z.boolean(),permission_note:text,max_chars:z.number().int().positive().max(2147483647).nullable().optional(),
    instructions_en:text.nullable().optional(),instructions_kn:text.nullable().optional(),
    directory_region:text.max(100).nullable().optional(),exact_category_label:text.nullable().optional(),evidence_ref:text.nullable().optional(),link_checked_at:text.nullable().optional(),...evidence,...provenance}).strict()),
  stations:z.array(z.object({station_code:stationCodeSchema,name:text.max(200),country_code:z.literal('IN'),network:text.max(80),active:z.boolean(),
    valid_until:text.nullable(),...provenance}).strict()),
  rules:z.array(z.object({rule_id:text,authority_id:text,channel_id:text,issue_type:text,criteria:z.union([intakeCriteriaSchema,publicIntakeCriteriaSchema]),
    active:z.boolean(),valid_until:text.nullable(),evidence_ref:text.nullable().optional(),...evidence,...provenance}).strict()),
}).strict();

export function validateRailwayCatalog(input:unknown,productionApply=false,directoryType: 'RAILWAY_INTAKE' | 'CIVIC_INTAKE_DIRECTORY' = 'RAILWAY_INTAKE'){
  const catalog=catalogSchema.parse(input);
  if(directoryType==='CIVIC_INTAKE_DIRECTORY'&&(catalog.stations.length||catalog.rules.length||catalog.channels.some(c=>!c.directory_region)))throw new Error('Civic directory cannot import station or scope rules');
  // An unverified parent can group identity-only directory links without becoming a verified owner.
  // This exception is catalog-local: no scope rules, no SAMPLE, and each linked channel must
  // independently pass the production evidence validator and match the reviewed system URL.
  const identityDirectoryParent=(authority:any)=>{
    const linked=catalog.channels.filter(c=>c.authority_id===authority.authority_id);
    return authority.type===directoryType&&authority.verification_status==='UNVERIFIED'
      &&authority.source===authority.official_website&&linked.length>0
      &&!catalog.rules.some(r=>r.authority_id===authority.authority_id)
      &&linked.every(c=>['official_intake','whatsapp'].includes(c.method)&&channelEvidenceGates(c,true).identity
        &&checkRecordErrors('railway-intake',c,'channel_id',true).length===0
        &&c.intake_scope_status==='NOT_ESTABLISHED'&&c.ownership_status==='NOT_ESTABLISHED'
        &&c.exact_category_label==null&&c.coverage_statement==null&&c.ownership_statement==null
        &&(c.method==='whatsapp'?actionableChannel(c):c.endpoint_ref===authority.official_website)&&c.official_url_checked===authority.official_website
        &&c.reviewer===authority.verified_by&&c.date_checked===authority.verification_date);
  };
  const groups=[['authority_id',catalog.authorities],['channel_id',catalog.channels],['station_code',catalog.stations],['rule_id',catalog.rules]] as const;
  for(const [idField,rows] of groups){
    if(new Set(rows.map((row:any)=>row[idField])).size!==rows.length)throw new Error('Duplicate catalog record');
    for(const row of rows){
      if(checkRecordErrors('railway-intake',row,idField,productionApply&&!(idField==='authority_id'&&identityDirectoryParent(row))).length)throw new Error('Invalid catalog provenance');
      if((idField==='authority_id'||idField==='station_code')&&row.verification_status==='VERIFIED'&&!currentReviewedRecord(row,idField==='station_code'))throw new Error('Invalid or expired verified record');
      if('active' in row&&row.active&&('identity_status' in row?!channelEvidenceGates(row).identity:row.verification_status!=='VERIFIED'))throw new Error('Unverified record cannot be active');
    }
  }
  const authorityIds=new Set(catalog.authorities.map(row=>row.authority_id));
  for(const channel of catalog.channels)if(!authorityIds.has(channel.authority_id))throw new Error('Unknown channel authority');
  for(const rule of catalog.rules){
    const channel=catalog.channels.find(row=>row.channel_id===rule.channel_id);
    if(!authorityIds.has(rule.authority_id)||!channel||channel.authority_id!==rule.authority_id||!channel.supported_issue_types.includes(rule.issue_type))throw new Error('Invalid intake rule links or unsupported issue');
    if(!(channel.method==='official_intake'?publicIntakeCriteriaSchema:intakeCriteriaSchema).safeParse(rule.criteria).success)throw new Error('Intake criteria must match channel method');
    if(rule.active&&(!channel.active||!channelEvidenceGates(channel).identity||catalog.authorities.find(row=>row.authority_id===rule.authority_id)?.verification_status!=='VERIFIED'))throw new Error('Active rule requires reviewed linked records');
  }
  return catalog;
}
export async function loadRailwayIntake(apply=false,civicDirectory=false){
  const file=path.resolve(__dirname,'../../../authority-data',civicDirectory?'municipal-intake-catalog.json':'railway-intake-catalog.json');
  const data=validateRailwayCatalog(JSON.parse(fs.readFileSync(file,'utf8')),apply&&process.env.NODE_ENV==='production',civicDirectory?'CIVIC_INTAKE_DIRECTORY':'RAILWAY_INTAKE');
  const categories=await prisma.issueCategory.findMany({select:{code:true}});
  if(data.channels.some(channel=>channel.supported_issue_types.some(code=>!categories.some(category=>category.code===code)))||data.rules.some(rule=>!categories.some(category=>category.code===rule.issue_type)))throw new Error('Unknown issue category');
  if(apply)await prisma.$transaction([
    ...data.authorities.map(row=>prisma.authority.upsert({where:{authority_id:row.authority_id},create:row,update:row})),
    ...data.channels.map(row=>prisma.submissionChannel.upsert({where:{channel_id:row.channel_id},create:row,update:row})),
    ...data.stations.map(row=>prisma.railwayStation.upsert({where:{station_code:row.station_code},create:row,update:row})),
    ...data.rules.map(row=>prisma.intakeRule.upsert({where:{rule_id:row.rule_id},create:row,update:row})),
  ]);
  return {applied:apply,authorities:data.authorities.length,channels:data.channels.length,stations:data.stations.length,rules:data.rules.length};
}
if(require.main===module)loadRailwayIntake(process.argv.includes('--apply'),process.argv.includes('--civic-directory')).then(result=>console.log(result))
  .catch(()=>{console.error('Official intake import rejected; review provenance, scope, links and expiry dates.');process.exitCode=1;})
  .finally(()=>prisma.$disconnect());
