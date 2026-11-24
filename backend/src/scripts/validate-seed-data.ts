import fs from 'fs';
import path from 'path';

interface BaseRecord {
  verification_status?: 'SAMPLE' | 'VERIFIED' | 'UNVERIFIED';
  source?: string;
  verification_date?: string;
  source_date?: string;
  verified_by?: string;
  [key: string]: any;
}

// Review dates are calendar dates for the India deployment, independent of host timezone.
export const reviewToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const SEED_DIR = path.resolve(__dirname, '../../../authority-data');

let errorCount = 0;
let verifiedCount = 0;
let unverifiedCount = 0;
let sampleCount = 0;

function logError(file: string, id: string, message: string) {
  console.error(`[VALIDATOR ERROR] ${file} (${id}): ${message}`);
  errorCount++;
}

const DISALLOWED_VERIFIERS = new Set(['ai', 'codex', 'antigravity', 'system', 'admin', 'test', 'unknown', 'civicflow']);

// Ward.boundary is geometry(MultiPolygon, 4326): positions must be plain [lon, lat] pairs (no height), rings closed.
const isPosition = (p: unknown): p is number[] => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const isClosedRing = (r: unknown) => Array.isArray(r) && r.length >= 4 && r.every(isPosition) && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const isPolygonRings = (rings: unknown) => Array.isArray(rings) && rings.length > 0 && rings.every(isClosedRing);
// A ward is one polygon, or several pieces (MultiPolygon) for wards split by a road, rail line or another ward.
export const isValidWardShape = (g: any) => g?.type === 'Polygon' ? isPolygonRings(g.coordinates)
  : g?.type === 'MultiPolygon' && Array.isArray(g.coordinates) && g.coordinates.length > 0 && g.coordinates.every(isPolygonRings);

export function isPersonalName(name: string): boolean {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim().normalize('NFC');
  if (trimmed.length < 2 || !/^[\p{L}\p{M}'’. -]+$/u.test(trimmed) || !/\p{L}/u.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('todo')) return false;
  const words = lower.match(/[\p{L}\p{M}]+/gu) ?? [];
  return !words.some(word => DISALLOWED_VERIFIERS.has(word));
}

export const evidenceStatuses=['UNVERIFIED','VERIFIED','CONFLICTING','NOT_ESTABLISHED'] as const;
const evidenceText=(v:unknown):v is string=>typeof v==='string'&&Boolean(v.trim())&&!/^(TODO|TBD|UNKNOWN|PLACEHOLDER)\b/i.test(v.trim());
export function channelEvidenceErrors(record:any,production=false):string[]{
  const errors:string[]=[];
  const statuses=['identity_status','intake_scope_status','ownership_status'];
  for(const key of statuses)if(!evidenceStatuses.includes(record?.[key]??'UNVERIFIED'))errors.push(`Invalid ${key}`);
  const reviewed=statuses.some(key=>['VERIFIED','NOT_ESTABLISHED','CONFLICTING'].includes(record?.[key]));
  if(reviewed){
    if(!isPersonalName(record?.reviewer))errors.push('Evidence reviewer must be a personal human name');
    const date=record?.date_checked;
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||date>reviewToday())errors.push('Evidence date_checked must be a real nonfuture review date');
    if(!evidenceText(record?.evidence_ref))errors.push('Evidence reference is required after review');
  }
  if(record?.identity_status==='VERIFIED'){
    try{const url=new URL(record.official_url_checked);if(url.protocol!=='https:'||url.username||url.password)throw new Error();}catch{errors.push('Identity requires a checked HTTPS official URL');}
    if(record.page_loaded_ok!==true)errors.push('Identity requires page_loaded_ok');
  }
  if(record?.intake_scope_status==='VERIFIED'&&!evidenceText(record.coverage_statement))errors.push('Verified intake scope requires coverage_statement');
  if(record?.ownership_status==='VERIFIED'&&!evidenceText(record.ownership_statement))errors.push('Verified ownership requires ownership_statement');
  // Channels/rules use the three evidence statuses plus active; legacy UNVERIFIED is not a gate. SAMPLE is always refused.
  if(production){
    if(record?.active!==true)errors.push('Production evidence records must be active');
    if(record?.verification_status==='SAMPLE')errors.push('Production refuses SAMPLE records');
    if(statuses.some(key=>(record?.[key]??'UNVERIFIED')==='UNVERIFIED'))errors.push('Production refuses unreviewed evidence statuses');
  }
  return errors;
}
export function channelEvidenceGates(record:any,production=process.env.NODE_ENV==='production'){
  const reviewValid=Boolean(record)&&channelEvidenceErrors(record,false).length===0;
  const usable=reviewValid&&record?.active===true&&!(production&&record?.verification_status==='SAMPLE');
  const identity=usable&&record.identity_status==='VERIFIED';
  return {identity,intakeScope:identity&&record.intake_scope_status==='VERIFIED',ownership:identity&&record.ownership_status==='VERIFIED',demoData:!production&&record?.verification_status==='SAMPLE',reviewValid};
}

export function channelEvidenceSnapshot(record:any){
  return Object.fromEntries(['active','identity_status','intake_scope_status','ownership_status','official_url_checked','page_loaded_ok','coverage_statement','ownership_statement','helpline_displayed','date_checked','reviewer','evidence_ref','notes'].map(key=>[key,record?.[key]]));
}

export function checkRecordErrors(
  file: string,
  record: BaseRecord,
  idField: string,
  isProduction: boolean
): string[] {
  const errors: string[] = [];

  if (!record.verification_status || !['SAMPLE', 'VERIFIED', 'UNVERIFIED'].includes(record.verification_status)) {
    errors.push(
      `Missing or invalid verification_status. Expected 'SAMPLE', 'VERIFIED', or 'UNVERIFIED', got '${record.verification_status}'`
    );
    return errors;
  }

  if (record.verification_status === 'SAMPLE') {
    if (isProduction) {
      errors.push(`Production failure: Record marked as 'SAMPLE' is not permitted in production`);
    }
  } else if (record.verification_status === 'UNVERIFIED') {
    if (isProduction && idField!=='channel_id' && idField!=='rule_id') {
      errors.push(`Production failure: Record marked as 'UNVERIFIED' is not permitted in production`);
    }
  } else if (record.verification_status === 'VERIFIED') {
    // Strict validation for VERIFIED records:
    // 1. verified_by must be a personal human name
    if (!record.verified_by || !isPersonalName(record.verified_by)) {
      errors.push(
        `Invalid verified_by for VERIFIED record: must be a personal human name (rejected: '${record.verified_by}')`
      );
    }

    // 2. source must be an https URL
    if (!record.source || typeof record.source !== 'string' || !record.source.startsWith('https://')) {
      errors.push(
        `Invalid source for VERIFIED record: must be a valid https:// URL, got '${record.source}'`
      );
    } else {
      try {
        const parsed = new URL(record.source);
        if (parsed.protocol !== 'https:') {
          errors.push(`Invalid source protocol for VERIFIED record: must be https://, got '${record.source}'`);
        }
      } catch {
        errors.push(`Invalid source URL format for VERIFIED record: '${record.source}'`);
      }
    }

    // 3. official_website must be a valid https:// URL if the model defines it
    if ('official_website' in record) {
      if (!record.official_website || typeof record.official_website !== 'string' || !record.official_website.startsWith('https://')) {
        errors.push(`Invalid or missing official_website for VERIFIED record: must be a valid https:// URL`);
      }
    }

    // 4. verification_date must be a valid date in the past
    const dateVal = file === 'wards.geojson' ? record.verification_date : record.verification_date || record.source_date;
    if (!dateVal || !/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
      errors.push(`Invalid or missing date ('${dateVal}') for VERIFIED record. Expected YYYY-MM-DD format`);
    } else {
      const parsedDate = new Date(dateVal + 'T00:00:00Z');
      if (isNaN(parsedDate.getTime())) {
        errors.push(`Invalid calendar date ('${dateVal}') for VERIFIED record`);
      } else {
        const todayStr = reviewToday();
        if (dateVal > todayStr) {
          errors.push(`verification_date ('${dateVal}') cannot be in the future for VERIFIED record`);
        }
      }
    }
  }

  if(idField==='channel_id'||idField==='rule_id'){
    errors.push(...channelEvidenceErrors(record,isProduction));
    if(isProduction&&(!evidenceText(record.source)||!evidenceText(record.verified_by)))errors.push('Production channel/rule requires non-placeholder source and verified_by');
  }

  // Common checks for all records (including UNVERIFIED & SAMPLE):
  if (idField === 'channel_id') {
    if (record.max_chars != null && (!Number.isSafeInteger(record.max_chars) || record.max_chars <= 0 || record.max_chars > 2147483647)) {
      errors.push('max_chars must be a positive safe integer or null');
    }
    for (const key of ['instructions_en', 'instructions_kn', 'exact_category_label', 'evidence_ref']) {
      if (record[key] != null && (typeof record[key] !== 'string' || !record[key].trim())) {
        errors.push(`${key} must be nonblank text or null`);
      }
    }
    for (const key of ['exact_category_label', 'evidence_ref']) {
      if (typeof record[key] === 'string' && /^(todo|tbd|unknown|placeholder)\b/i.test(record[key].trim())) {
        errors.push(`${key} cannot be a placeholder`);
      }
    }
    if (record.link_checked_at != null) {
      const value = record.link_checked_at;
      const parsed = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
      if (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value > reviewToday()) {
        errors.push('link_checked_at must be a real nonfuture calendar date or null');
      }
    }
    if (record.exact_category_label != null && (!Array.isArray(record.supported_issue_types) || record.supported_issue_types.length !== 1)) {
      errors.push('An exact category label requires one channel record per supported issue type');
    }
  }

  // Legacy records may lack handoff evidence. Runtime handoff gates must reject
  // actions until those nullable fields have been reviewed and populated.
  if (!record.source || typeof record.source !== 'string' || record.source.trim().length === 0) {
    errors.push(`Missing or empty source`);
  }

  if (!record.verified_by || typeof record.verified_by !== 'string' || record.verified_by.trim().length === 0) {
    errors.push(`Missing or empty verified_by`);
  }

  return errors;
}

export function validateRecord(file: string, record: BaseRecord, idField: string, isProduction: boolean) {
  const id = record[idField] || 'UNKNOWN_ID';

  if (record.verification_status === 'SAMPLE') {
    sampleCount++;
  } else if (record.verification_status === 'UNVERIFIED') {
    unverifiedCount++;
  } else if (record.verification_status === 'VERIFIED') {
    verifiedCount++;
  }

  const errors = checkRecordErrors(file, record, idField, isProduction);
  for (const err of errors) {
    logError(file, id, err);
  }
}

export function runValidation(forceProduction?: boolean): boolean {
  const isProduction =
    forceProduction ??
    (process.env.NODE_ENV === 'production' || process.argv.includes('--prod'));
  errorCount = 0;
  verifiedCount = 0;
  unverifiedCount = 0;
  sampleCount = 0;

  console.log(`Starting authority seed validation in ${SEED_DIR}...`);
  console.log(
    `Environment mode: ${isProduction ? 'PRODUCTION (strict, no UNVERIFIED or SAMPLE allowed)' : 'DEVELOPMENT/TEST'}`
  );

  // 1. Load JSON seed files
  const states: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'states.json'), 'utf8'));
  const districts: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'districts.json'), 'utf8'));
  const apexBodies: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'apex-bodies.json'), 'utf8'));
  const localBodies: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'local-bodies.json'), 'utf8'));
  const categories: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'issue-categories.json'), 'utf8'));
  const authorities: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'authorities.json'), 'utf8'));
  const departments: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'departments.json'), 'utf8'));
  const channels: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'submission-channels.json'), 'utf8'));
  const routingRules: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'routing-rules.json'), 'utf8'));

  // 2. Validate records
  states.forEach(r => validateRecord('states.json', r, 'state_id', isProduction));
  districts.forEach(r => validateRecord('districts.json', r, 'district_id', isProduction));
  apexBodies.forEach(r => validateRecord('apex-bodies.json', r, 'apex_id', isProduction));
  localBodies.forEach(r => validateRecord('local-bodies.json', r, 'local_body_id', isProduction));
  categories.forEach(r => validateRecord('issue-categories.json', r, 'category_id', isProduction));
  authorities.forEach(r => validateRecord('authorities.json', r, 'authority_id', isProduction));
  departments.forEach(r => validateRecord('departments.json', r, 'department_id', isProduction));
  channels.forEach(r => validateRecord('submission-channels.json', r, 'channel_id', isProduction));
  routingRules.forEach(r => validateRecord('routing-rules.json', r, 'rule_id', isProduction));

  // 3. Foreign key integrity checks
  const stateIds = new Set(states.map(s => s.state_id));
  const districtIds = new Set(districts.map(d => d.district_id));
  const apexIds = new Set(apexBodies.map(a => a.apex_id));
  const localBodyIds = new Set(localBodies.map(l => l.local_body_id));
  const authorityIds = new Set(authorities.map(a => a.authority_id));
  const departmentIds = new Set(departments.map(d => d.department_id));

  districts.forEach(d => {
    if (!stateIds.has(d.state_id)) logError('districts.json', d.district_id, `Foreign key invalid: state_id '${d.state_id}' not found in states`);
  });

  apexBodies.forEach(a => {
    if (!stateIds.has(a.state_id)) logError('apex-bodies.json', a.apex_id, `Foreign key invalid: state_id '${a.state_id}' not found in states`);
  });

  localBodies.forEach(l => {
    if (!apexIds.has(l.apex_id)) logError('local-bodies.json', l.local_body_id, `Foreign key invalid: apex_id '${l.apex_id}' not found in apex-bodies`);
    if (!districtIds.has(l.district_id)) logError('local-bodies.json', l.local_body_id, `Foreign key invalid: district_id '${l.district_id}' not found in districts`);
  });

  authorities.forEach(a => {
    // local_body_id is nullable per user requirement (2)
    if (a.local_body_id && !localBodyIds.has(a.local_body_id)) {
      logError('authorities.json', a.authority_id, `Foreign key invalid: local_body_id '${a.local_body_id}' not found in local-bodies`);
    }
  });

  departments.forEach(d => {
    if (!authorityIds.has(d.authority_id)) logError('departments.json', d.department_id, `Foreign key invalid: authority_id '${d.authority_id}' not found in authorities`);
  });

  channels.forEach(c => {
    if (!authorityIds.has(c.authority_id)) logError('submission-channels.json', c.channel_id, `Foreign key invalid: authority_id '${c.authority_id}' not found in authorities`);
  });

  routingRules.forEach(r => {
    if (!authorityIds.has(r.authority_id)) logError('routing-rules.json', r.rule_id, `Foreign key invalid: authority_id '${r.authority_id}' not found in authorities`);
    if (!departmentIds.has(r.department_id)) logError('routing-rules.json', r.rule_id, `Foreign key invalid: department_id '${r.department_id}' not found in departments`);
    if (r.local_body_id && !localBodyIds.has(r.local_body_id)) logError('routing-rules.json', r.rule_id, `Foreign key invalid: local_body_id '${r.local_body_id}' not found in local-bodies`);
  });

  // 4. Validate GeoJSON files
  const wardsGeo: any = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'wards.geojson'), 'utf8'));
  if (wardsGeo.type !== 'FeatureCollection' || !Array.isArray(wardsGeo.features)) {
    logError('wards.geojson', 'root', 'Invalid GeoJSON: must be FeatureCollection');
  } else {
    wardsGeo.features.forEach((feat: any) => {
      validateRecord('wards.geojson', feat.properties, 'ward_id', isProduction);
      if (feat.properties.local_body_id && !localBodyIds.has(feat.properties.local_body_id)) {
        logError('wards.geojson', feat.properties.ward_id, `Foreign key invalid: local_body_id '${feat.properties.local_body_id}' not found in local-bodies`);
      }
      if (!isValidWardShape(feat.geometry)) {
        logError('wards.geojson', feat.properties.ward_id, `Geometry must be a Polygon or MultiPolygon of closed [lon, lat] rings`);
      }
    });
  }

  const serviceAreasGeo: any = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'service-areas.geojson'), 'utf8'));
  if (serviceAreasGeo.type !== 'FeatureCollection' || !Array.isArray(serviceAreasGeo.features)) {
    logError('service-areas.geojson', 'root', 'Invalid GeoJSON: must be FeatureCollection');
  } else {
    serviceAreasGeo.features.forEach((feat: any) => {
      validateRecord('service-areas.geojson', feat.properties, 'service_area_id', isProduction);
      if (!authorityIds.has(feat.properties.authority_id)) {
        logError('service-areas.geojson', feat.properties.service_area_id, `Foreign key invalid: authority_id '${feat.properties.authority_id}' not found in authorities`);
      }
      if (!feat.geometry || feat.geometry.type !== 'Polygon') {
        logError('service-areas.geojson', feat.properties.service_area_id, `Geometry must be a Polygon`);
      }
    });
  }

  console.log(
    `Validation Complete: ${verifiedCount} VERIFIED records, ${unverifiedCount} UNVERIFIED records, ${sampleCount} SAMPLE records.`
  );
  if (errorCount > 0) {
    console.error(`Seed validation FAILED with ${errorCount} error(s).`);
    return false;
  }
  console.log(`All seed data passed validation successfully.`);
  return true;
}

if (require.main === module) {
  const success = runValidation();
  process.exit(success ? 0 : 1);
}
