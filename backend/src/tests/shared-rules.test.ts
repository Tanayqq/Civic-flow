import { describe, expect, it } from 'vitest';
import { isCalendarDate } from '../scripts/validate-seed-data';
import { hasCitizenFiled } from '../modules/complaint/case-guidance';
import { buildWardCandidates } from '../scripts/import-ward-candidates';
import { followUpSchema } from '../modules/complaint/follow-up';

describe('isCalendarDate', () => {
  it.each(['2026-10-19', '2028-02-29'])('accepts %s', value => expect(isCalendarDate(value)).toBe(true));
  it.each(['2026-02-29', '2026-02-30', '2026-13-45', '2026-1-5', '2026-10-19T00:00:00Z', ' 2026-10-19', '', null, undefined, 20261019])('rejects %s', value => expect(isCalendarDate(value)).toBe(false));
  it('gives the import tool its helpful message for an impossible month', () => {
    expect(() => buildWardCandidates({}, { sourceUrl: 'https://official.example/x', sourceDate: '2026-13-45', license: 'x' } as any)).toThrow('--source-date must be YYYY-MM-DD');
  });
  it('a malformed reply date still returns both validation messages', () => {
    const result = followUpSchema.safeParse({ outcome: 'CHECKED', reminderOptIn: false, replyDate: 'soon' });
    expect(result.error?.issues.map(issue => issue.message)).toEqual(['Invalid', 'Invalid input']);
  });
});

describe('hasCitizenFiled', () => {
  const filed = [{ status: 'DRAFT' }, { status: 'FILED_BY_CITIZEN' }];
  it.each([
    ['FILED_BY_CITIZEN', [], true], ['OFFICIAL_REFERENCE_RECORDED', [], true], ['READY_TO_FILE', filed, true],
    ['DRAFT', [], false], ['READY_TO_FILE', [{ status: 'DRAFT' }], false], ['SUBMITTED', [], false],
  ])('%s with that history → %s', (status, status_history, expected) => expect(hasCitizenFiled({ status, status_history })).toBe(expected));
});
