import { describe, it, expect } from 'vitest';
import { buildOutcomeReport, publicView, renderOutcomeHtml, shown } from '../scripts/report-outcomes';

const day = (n: number) => new Date(Date.UTC(2026, 10, 1 + n));
const filedCase = (id: string, extra: any = {}) => ({
  id, status: 'FILED_BY_CITIZEN', official_reference: null, category: 'Potholes & Road Damage', corporation: 'Bengaluru South City Corporation',
  status_history: [{ status: 'DRAFT', timestamp: day(0) }, { status: 'READY_TO_FILE', timestamp: day(0) }, { status: 'FILED_BY_CITIZEN', timestamp: day(1) }], ...extra,
});

describe('outcome report', () => {
  const cases = [
    ...Array.from({ length: 6 }, (_, i) => filedCase(`f${i}`)),
    filedCase('ref', { status: 'OFFICIAL_REFERENCE_RECORDED', official_reference: 'ABC-1' }),
    { id: 'draft', status: 'DRAFT', official_reference: null, category: 'Garbage Dumping & Sanitation', corporation: null, status_history: [{ status: 'DRAFT', timestamp: day(0) }] },
  ];
  // f0 was "still there" then "fixed": only the latest outcome counts.
  const events = [
    { entity_id: 'f0', metadata: { outcome: 'STILL_THERE' }, created_at: day(3) },
    { entity_id: 'f0', metadata: { outcome: 'FIXED' }, created_at: day(5) },
    { entity_id: 'f1', metadata: { outcome: 'STILL_THERE' }, created_at: day(4) },
    { entity_id: 'f2', metadata: { outcome: 'FOLLOW_UP_SENT' }, created_at: day(4) },
  ];
  const report = buildOutcomeReport(cases, events, day(30));

  it('counts the funnel from started to citizen-reported outcome', () => {
    expect(report.funnel).toEqual({ reportsStarted: 8, readyToFile: 7, filedByCitizen: 7, referenceRecorded: 1, withCitizenOutcome: 2 });
    expect(report.latestOutcomes.FIXED).toBe(1);
    expect(report.latestOutcomes.STILL_THERE).toBe(1);
    expect(report.byCorporation.map(r => r.name)).toEqual(['Bengaluru South City Corporation', 'Location not matched to a corporation']);
  });

  it('bands small totals and withholds any breakdown that would reveal a count of 1-4', () => {
    expect(shown(0)).toBe('0');
    expect(shown(4)).toBe('fewer than 5');
    expect(shown(5)).toBe('5');
    expect(shown(7)).toBe('5');
    expect(shown(8)).toBe('10');
    const v = publicView(report);
    expect(v.funnel.reportsStarted).toBe('10');
    expect(v.funnel.referenceRecorded).toBe('fewer than 5');
    expect(v.latestOutcomes).toBeNull();
    expect(v.byIssueType).toBeNull();
    expect(v.byCorporation).toBeNull();
    expect(v.medianDaysToFirstReportedFix).toBeNull();
  });

  it('cannot be reconstructed by subtraction (5+1 and 5+1+1 splits)', () => {
    const typed = (n: number, category: string, p: string) => Array.from({ length: n }, (_, i) => filedCase(`${p}${i}`, { category }));
    const fiveOne = publicView(buildOutcomeReport([...typed(5, 'A', 'a'), ...typed(1, 'B', 'b')], typed(5, 'A', 'a').map(c => ({ entity_id: c.id, metadata: { outcome: 'FIXED' }, created_at: day(5) }))));
    expect(fiveOne.byIssueType).toBeNull();
    expect(fiveOne.latestOutcomes?.['Fixed']).toBe('5');
    expect(JSON.stringify(fiveOne)).not.toContain('"B"');
    expect(publicView(buildOutcomeReport([...typed(5, 'A', 'a'), ...typed(1, 'B', 'b'), ...typed(1, 'C', 'c')], [])).byIssueType).toBeNull();
    const html = renderOutcomeHtml(buildOutcomeReport([...typed(5, 'A', 'a'), ...typed(1, 'B', 'b')], []));
    expect(html).toContain('Not shown yet');
    expect(html).not.toContain('<td>B</td>');
    const big = publicView(buildOutcomeReport([...typed(5, 'A', 'a'), ...typed(6, 'B', 'b')], []));
    expect(big.byIssueType?.map(r => [r.name, r.reports])).toEqual([['B', '5'], ['A', '5']]);
    // 6 started and 5 filed both publish as 5, so the one unfiled report can't be found by subtraction.
    const sixFive = publicView(buildOutcomeReport([...typed(5, 'A', 'a'), { id: 'd', status: 'DRAFT', official_reference: null, category: 'A', corporation: null, status_history: [] }], []));
    expect([sixFive.funnel.reportsStarted, sixFive.funnel.filedByCitizen]).toEqual(['5', '5']);
  });

  it('renders a self-contained page and escapes names', () => {
    const html = renderOutcomeHtml(buildOutcomeReport(Array.from({ length: 5 }, (_, i) => filedCase(`x${i}`, { category: '<script>alert(1)</script>' })), []));
    expect(html).toContain('<title>CivicFlow outcome report</title>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('reported by citizens');
  });
});
