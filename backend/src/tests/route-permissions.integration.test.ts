import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

// Every route that needs a session. ":complaint" and ":photo" are filled with another person's records.
// Two photo routes answer 403 instead of 404; both refuse.
const owned: [string, string, object?, number?][] = [
  ['get', '/api/complaints/:complaint'], ['get', '/api/complaints/:complaint/handoff'],
  ['post', '/api/complaints/:complaint/handoff-opened', { channelId: 'x', consent: true }],
  ['post', '/api/complaints/:complaint/handoff-link-problem', { channelId: 'x' }],
  ['post', '/api/complaints/:complaint/prepare'], ['post', '/api/complaints/:complaint/mark-filed'],
  ['post', '/api/complaints/:complaint/reference', { reference: 'STOLEN' }],
  ['post', '/api/complaints/:complaint/follow-ups', { outcome: 'STILL_THERE', reminderOptIn: false }],
  ['get', '/api/complaints/:complaint/follow-up-pack'], ['post', '/api/complaints/:complaint/landmark', { landmark: 'Changed' }],
  ['post', '/api/complaints/:complaint/share', { summary: 'Made public', area: 'Somewhere', consent: true }],
  ['post', '/api/complaints/:complaint/share/revoke'],
  ['post', '/api/evidence/init', { complaintId: ':complaint', fileSize: 10, mimeType: 'image/jpeg' }],
  ['put', '/api/evidence/:photo/upload', {}, 403], ['post', '/api/evidence/:photo/complete', {}, 403], ['get', '/api/evidence/:photo/status'], ['get', '/api/evidence/:photo/content'],
];
const personal: [string, string, object?][] = [
  ['get', '/api/me'], ['get', '/api/me/export'], ['get', '/api/auth/me'], ['delete', '/api/auth/me/data'], ['delete', '/api/me/data'],
  ['get', '/api/complaints'], ['post', '/api/complaints'], ['post', '/api/complaints/analyze'], ['post', '/api/complaints/draft'],
  ['get', '/api/complaints/duplicates'], ['get', '/api/complaints/nearby'],
  ['get', '/api/location/search?q=x'], ['get', '/api/location/nearby-landmarks'], ['get', '/api/location/reverse-geocode'],
  ['post', `/api/shared/${'a'.repeat(64)}/observe`], ['post', `/api/shared/${'a'.repeat(64)}/report`],
];

describe('who may use each private route', () => {
  const users: string[] = [];
  let ip = 0, stranger = '', complaint = '', photo = '';
  const call = (method: string, url: string, cookie: string, body?: object) => {
    const fill = (text: string) => text.replace(':complaint', complaint).replace(':photo', photo);
    return request(app)[method as 'get'](fill(url)).set('X-Forwarded-For', `10.89.0.${++ip}, 1.1.1.1`).set('X-Requested-With', 'XMLHttpRequest')
      .set('Idempotency-Key', randomUUID()).set('Cookie', cookie).send(body && JSON.parse(fill(JSON.stringify(body))));
  };
  const guest = async () => {
    const res = await call('post', '/api/auth/guest', '', { consentGiven: true });
    users.push(res.body.data.user.id);
    return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  };
  const record = () => prisma.complaint.findUniqueOrThrow({ where: { id: complaint }, include: { evidence: true, status_history: true } });

  beforeAll(async () => {
    const owner = await guest();
    stranger = await guest();
    const saved = await call('post', '/api/complaints', owner, { categoryId: 'cat-pothole', description: 'Private report', locationLat: 13.35, locationLng: 77.2 });
    complaint = saved.body.data.complaint.id;
    await prisma.complaint.update({ where: { id: complaint }, data: { status: 'FILED_BY_CITIZEN' } }); // the state in which most actions are allowed
    photo = (await prisma.evidence.create({ data: { complaint_id: complaint, file_path: 'evidence/none.jpg', file_size: 10, mime_type: 'image/jpeg', server_sha256: '' } })).id;
  });
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); });

  it.each([...owned, ...personal])('signed out: %s %s is refused', async (method, url, body) => {
    expect((await call(method, url, '', body)).status).toBe(401);
  });

  it.each(owned)('another person: %s %s is refused and changes nothing', async (method, url, body, status = 404) => {
    const before = await record(), res = await call(method, url, stranger, body);
    expect([res.status, JSON.stringify(res.body).includes('Private report')]).toEqual([status, false]);
    expect(await record()).toEqual(before);
  });
});
