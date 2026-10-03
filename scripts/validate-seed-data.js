"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runValidation = runValidation;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const SEED_DIR = path_1.default.resolve(__dirname, '../authority-data');
let errorCount = 0;
let verifiedCount = 0;
let sampleCount = 0;
function logError(file, id, message) {
    console.error(`[VALIDATOR ERROR] ${file} (${id}): ${message}`);
    errorCount++;
}
function validateRecord(file, record, idField, isProduction) {
    const id = record[idField] || 'UNKNOWN_ID';
    if (!record.verification_status || !['SAMPLE', 'VERIFIED', 'UNVERIFIED'].includes(record.verification_status)) {
        logError(file, id, `Missing or invalid verification_status. Expected 'SAMPLE', 'VERIFIED', or 'UNVERIFIED', got '${record.verification_status}'`);
    }
    else if (record.verification_status === 'SAMPLE') {
        sampleCount++;
        if (isProduction) {
            logError(file, id, `Production failure: Record marked as 'SAMPLE' is not permitted in production`);
        }
    }
    else if (record.verification_status === 'UNVERIFIED') {
        if (isProduction) {
            logError(file, id, `Production failure: Record marked as 'UNVERIFIED' is not permitted in production`);
        }
    }
    else if (record.verification_status === 'VERIFIED') {
        verifiedCount++;
    }
    if (!record.source || typeof record.source !== 'string' || record.source.trim().length === 0) {
        logError(file, id, `Missing or empty source`);
    }
    const dateVal = record.verification_date || record.source_date;
    if (!dateVal || !/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
        logError(file, id, `Invalid or missing date ('${dateVal}'). Expected YYYY-MM-DD format`);
    }
    if (!record.verified_by || typeof record.verified_by !== 'string' || record.verified_by.trim().length === 0) {
        logError(file, id, `Missing or empty verified_by`);
    }
}
function runValidation() {
    const isProduction = process.env.NODE_ENV === 'production';
    errorCount = 0;
    verifiedCount = 0;
    sampleCount = 0;
    console.log(`Starting authority seed validation in ${SEED_DIR}...`);
    console.log(`Environment mode: ${isProduction ? 'PRODUCTION (strict, no SAMPLE allowed)' : 'DEVELOPMENT/TEST'}`);
    // 1. Load JSON seed files
    const states = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'states.json'), 'utf8'));
    const districts = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'districts.json'), 'utf8'));
    const apexBodies = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'apex-bodies.json'), 'utf8'));
    const localBodies = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'local-bodies.json'), 'utf8'));
    const categories = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'issue-categories.json'), 'utf8'));
    const authorities = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'authorities.json'), 'utf8'));
    const departments = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'departments.json'), 'utf8'));
    const channels = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'submission-channels.json'), 'utf8'));
    const routingRules = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'routing-rules.json'), 'utf8'));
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
        if (!stateIds.has(d.state_id))
            logError('districts.json', d.district_id, `Foreign key invalid: state_id '${d.state_id}' not found in states`);
    });
    apexBodies.forEach(a => {
        if (!stateIds.has(a.state_id))
            logError('apex-bodies.json', a.apex_id, `Foreign key invalid: state_id '${a.state_id}' not found in states`);
    });
    localBodies.forEach(l => {
        if (!apexIds.has(l.apex_id))
            logError('local-bodies.json', l.local_body_id, `Foreign key invalid: apex_id '${l.apex_id}' not found in apex-bodies`);
        if (!districtIds.has(l.district_id))
            logError('local-bodies.json', l.local_body_id, `Foreign key invalid: district_id '${l.district_id}' not found in districts`);
    });
    authorities.forEach(a => {
        // local_body_id is nullable per user requirement (2)
        if (a.local_body_id && !localBodyIds.has(a.local_body_id)) {
            logError('authorities.json', a.authority_id, `Foreign key invalid: local_body_id '${a.local_body_id}' not found in local-bodies`);
        }
    });
    departments.forEach(d => {
        if (!authorityIds.has(d.authority_id))
            logError('departments.json', d.department_id, `Foreign key invalid: authority_id '${d.authority_id}' not found in authorities`);
    });
    channels.forEach(c => {
        if (!authorityIds.has(c.authority_id))
            logError('submission-channels.json', c.channel_id, `Foreign key invalid: authority_id '${c.authority_id}' not found in authorities`);
    });
    routingRules.forEach(r => {
        if (!authorityIds.has(r.authority_id))
            logError('routing-rules.json', r.rule_id, `Foreign key invalid: authority_id '${r.authority_id}' not found in authorities`);
        if (!departmentIds.has(r.department_id))
            logError('routing-rules.json', r.rule_id, `Foreign key invalid: department_id '${r.department_id}' not found in departments`);
        if (r.local_body_id && !localBodyIds.has(r.local_body_id))
            logError('routing-rules.json', r.rule_id, `Foreign key invalid: local_body_id '${r.local_body_id}' not found in local-bodies`);
    });
    // 4. Validate GeoJSON files
    const wardsGeo = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'wards.geojson'), 'utf8'));
    if (wardsGeo.type !== 'FeatureCollection' || !Array.isArray(wardsGeo.features)) {
        logError('wards.geojson', 'root', 'Invalid GeoJSON: must be FeatureCollection');
    }
    else {
        wardsGeo.features.forEach((feat) => {
            validateRecord('wards.geojson', feat.properties, 'ward_id', isProduction);
            if (feat.properties.local_body_id && !localBodyIds.has(feat.properties.local_body_id)) {
                logError('wards.geojson', feat.properties.ward_id, `Foreign key invalid: local_body_id '${feat.properties.local_body_id}' not found in local-bodies`);
            }
            if (!feat.geometry || feat.geometry.type !== 'Polygon') {
                logError('wards.geojson', feat.properties.ward_id, `Geometry must be a Polygon`);
            }
        });
    }
    const serviceAreasGeo = JSON.parse(fs_1.default.readFileSync(path_1.default.join(SEED_DIR, 'service-areas.geojson'), 'utf8'));
    if (serviceAreasGeo.type !== 'FeatureCollection' || !Array.isArray(serviceAreasGeo.features)) {
        logError('service-areas.geojson', 'root', 'Invalid GeoJSON: must be FeatureCollection');
    }
    else {
        serviceAreasGeo.features.forEach((feat) => {
            validateRecord('service-areas.geojson', feat.properties, 'service_area_id', isProduction);
            if (!authorityIds.has(feat.properties.authority_id)) {
                logError('service-areas.geojson', feat.properties.service_area_id, `Foreign key invalid: authority_id '${feat.properties.authority_id}' not found in authorities`);
            }
            if (!feat.geometry || feat.geometry.type !== 'Polygon') {
                logError('service-areas.geojson', feat.properties.service_area_id, `Geometry must be a Polygon`);
            }
        });
    }
    console.log(`Validation Complete: ${verifiedCount} VERIFIED records, ${sampleCount} SAMPLE records.`);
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
