import {describe,it,expect,afterEach} from 'vitest';
import request from 'supertest';
import {app} from '../app';
import {env} from '../config/env';
import {privacyContact} from '../modules/privacy/privacy.routes';
const original=env.CONTACT_EMAIL;afterEach(()=>{env.CONTACT_EMAIL=original;});
describe('public privacy contact',()=>{
 it('returns no address when unconfigured',async()=>{env.CONTACT_EMAIL='';const r=await request(app).get('/api/privacy');expect(r.status).toBe(200);expect(r.body.data).toEqual({contactEmail:null});expect(r.headers['cache-control']).toBe('no-store');});
 it('returns only a validated configured address',async()=>{env.CONTACT_EMAIL=' privacy@example.test ';const r=await request(app).get('/api/privacy');expect(r.body.data).toEqual({contactEmail:'privacy@example.test'});});
 it.each(['not-an-email','x@example.test\r\nBcc:bad@example.test','javascript:alert(1)',undefined])('never exposes invalid address %s',value=>{expect(privacyContact(value)).toBeNull();});
 it('keeps export authenticated',async()=>{expect((await request(app).get('/api/me/export')).status).toBe(401);});
});
