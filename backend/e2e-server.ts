// The real server for the browser tests: own empty database, photos in a temporary folder, no outside services.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { prepareTestDatabase, testEnvironment } from './test-database';
import { reviewedEvidence } from './src/tests/evidence-fixtures';

const env = testEnvironment('civicflow_e2e');
Object.assign(process.env, env, { PORT: process.env.E2E_API_PORT || '4100', CORS_ORIGINS: process.env.E2E_ORIGIN || 'http://localhost:5180' });
prepareTestDatabase(env);
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'civicflow-e2e-')));

async function start() {
  const { prisma } = await import('./src/infrastructure/db');
  await prisma.user.deleteMany();
  // An invented official channel, so filing can be walked through without naming or contacting a real authority.
  const page = 'https://sample.example.invalid/form', today = new Date().toISOString().slice(0, 10), id = 'SAMPLE-e2e';
  const reviewed = { verification_status: 'VERIFIED' as const, source: page, verification_date: today, verified_by: 'Sample Reviewer' };
  await prisma.authority.deleteMany({ where: { authority_id: id } });
  await prisma.authority.create({ data: { authority_id: id, name: 'SAMPLE Test Desk', type: 'SAMPLE', contact_ref: 'SAMPLE', official_website: page, ...reviewed } });
  await prisma.submissionChannel.create({ data: { ...reviewedEvidence(page), channel_id: id, authority_id: id, method: 'manual', endpoint_ref: page,
    supported_issue_types: ['garbage_dumping'], link_checked_at: today, exact_category_label: 'SAMPLE garbage', ...reviewed } });
  await import('./src/server');
}
start().catch((error) => { console.error(error); process.exit(1); });
