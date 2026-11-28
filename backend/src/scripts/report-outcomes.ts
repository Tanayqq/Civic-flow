import fs from 'fs';
import { prisma } from '../infrastructure/db';
import { citizenCaseMetrics } from './report-case-outcomes';

// Aggregate, citizen-reported outcome report for pitches (GBA, councillors, funders).
// Usage: npm run report:outcomes            -> JSON to stdout
//        npm run report:outcomes -- --html outcome-report.html
// Counts only: no names, descriptions, reference numbers, locations or account identifiers.

const FILED = ['FILED_BY_CITIZEN', 'OFFICIAL_REFERENCE_RECORDED', 'SUBMITTED'];
const OUTCOMES = ['FIXED', 'PARTLY_FIXED', 'STILL_THERE', 'NOT_OURS', 'CHECKED', 'CLOSED'] as const;
const OUTCOME_LABELS: Record<string, string> = {
  FIXED: 'Fixed', PARTLY_FIXED: 'Partly fixed', STILL_THERE: 'Still there',
  NOT_OURS: 'Office said not theirs', CHECKED: 'Checked / reply recorded', CLOSED: 'Closed',
};
// Small groups could point to one person's report. Every published number is rounded to the
// nearest 5 (1-4 shown as a band), so exact small groups can't be found by subtracting one
// published number from another; a breakdown table is withheld entirely if any count in it is 1-4.
export const SMALL_COUNT = 5;
export const shown = (n: number): string => (n === 0 ? '0' : n < SMALL_COUNT ? `fewer than ${SMALL_COUNT}` : String(Math.round(n / SMALL_COUNT) * SMALL_COUNT));
const safeToBreakDown = (values: number[]) => values.every(v => v === 0 || v >= SMALL_COUNT);

type Case = { id: string; status: string; official_reference: string | null; category: string; corporation: string | null; status_history: { status: string; timestamp: Date | string }[] };
type Event = { entity_id: string | null; metadata: any; created_at: Date | string };
type Row = { name: string; reports: number; filed: number; reportedFixed: number };

export function buildOutcomeReport(cases: Case[], events: Event[], generatedAt = new Date()) {
  const latest = new Map<string, string>();
  for (const e of [...events].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())) {
    if (e.entity_id && OUTCOMES.includes(e.metadata?.outcome)) latest.set(e.entity_id, e.metadata.outcome);
  }
  const seen = (c: Case, s: string) => c.status === s || c.status_history.some(h => h.status === s);
  const isFiled = (c: Case) => FILED.some(s => seen(c, s));
  const filed = cases.filter(isFiled);
  const group = (key: (c: Case) => string): Row[] => {
    const rows = new Map<string, Row>();
    for (const c of cases) {
      const name = key(c);
      const r = rows.get(name) || { name, reports: 0, filed: 0, reportedFixed: 0 };
      r.reports++; if (isFiled(c)) r.filed++; if (latest.get(c.id) === 'FIXED') r.reportedFixed++;
      rows.set(name, r);
    }
    return [...rows.values()].sort((a, b) => b.reports - a.reports || a.name.localeCompare(b.name));
  };
  const outcomeCounts = Object.fromEntries(OUTCOMES.map(o => [o, filed.filter(c => latest.get(c.id) === o).length]));
  const timing = citizenCaseMetrics(filed, events);
  return {
    generatedAt: generatedAt.toISOString(),
    funnel: {
      reportsStarted: cases.length,
      readyToFile: cases.filter(c => isFiled(c) || seen(c, 'READY_TO_FILE')).length,
      filedByCitizen: filed.length,
      referenceRecorded: filed.filter(c => c.official_reference?.trim() || seen(c, 'OFFICIAL_REFERENCE_RECORDED')).length,
      withCitizenOutcome: filed.filter(c => latest.has(c.id)).length,
    },
    latestOutcomes: outcomeCounts,
    medianDaysToFirstReportedFix: timing.medianDaysToFirstCitizenReportedFix,
    casesInMedian: timing.datedCasesInMedian,
    byIssueType: group(c => c.category),
    byCorporation: group(c => c.corporation || 'Location not matched to a corporation'),
    note: 'All outcomes are reported by citizens, not verified by any authority. CivicFlow does not claim it caused any repair.',
  };
}

export type OutcomeReport = ReturnType<typeof buildOutcomeReport>;

// What may leave the database: every breakdown count passed through the small-count band.
export function publicView(r: OutcomeReport) {
  // null = withheld because a count of 1-4 could be worked out from the rest of the report.
  const rows = (list: Row[]) => safeToBreakDown(list.flatMap(x => [x.reports, x.filed, x.reportedFixed]))
    ? list.map(x => ({ name: x.name, reports: shown(x.reports), filed: shown(x.filed), reportedFixed: shown(x.reportedFixed) }))
    : null;
  const outcomes = Object.entries(r.latestOutcomes);
  return {
    ...r,
    funnel: Object.fromEntries(Object.entries(r.funnel).map(([k, v]) => [k, shown(v)])),
    latestOutcomes: safeToBreakDown(outcomes.map(([, v]) => v)) ? Object.fromEntries(outcomes.map(([k, v]) => [OUTCOME_LABELS[k], shown(v)])) : null,
    medianDaysToFirstReportedFix: r.casesInMedian >= SMALL_COUNT && r.medianDaysToFirstReportedFix !== null ? Math.round(r.medianDaysToFirstReportedFix * 10) / 10 : null,
    casesInMedian: shown(r.casesInMedian),
    byIssueType: rows(r.byIssueType),
    byCorporation: rows(r.byCorporation),
  };
}

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));

export function renderOutcomeHtml(r: OutcomeReport): string {
  const v = publicView(r);
  const funnelLabels: Record<string, string> = {
    reportsStarted: 'Reports started', readyToFile: 'Ready to file', filedByCitizen: 'Filed by citizen (citizen-confirmed)',
    referenceRecorded: 'Official reference number recorded', withCitizenOutcome: 'Citizen reported an outcome',
  };
  const withheld = `<p class="muted">Not shown yet: too few reports to break this down without revealing small numbers.</p>`;
  const table = (title: string, list: ReturnType<typeof publicView>['byIssueType']) => `
  <h2>${esc(title)}</h2>
  ${!list ? withheld : `<table><thead><tr><th>Name</th><th>Reports</th><th>Filed</th><th>Latest: fixed</th></tr></thead><tbody>
  ${list.length ? list.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.reports)}</td><td>${esc(x.filed)}</td><td>${esc(x.reportedFixed)}</td></tr>`).join('') : '<tr><td colspan="4">No reports yet</td></tr>'}
  </tbody></table>`}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CivicFlow outcome report</title>
<style>
 body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0 auto;max-width:860px;padding:24px 16px;color:#242424;background:#fff;line-height:1.5}
 h1{font-size:1.6rem;margin:0 0 4px} h2{font-size:1.15rem;margin-top:32px} .muted{color:#616161;font-size:.9rem}
 table{width:100%;border-collapse:collapse;margin-top:8px} th,td{text-align:left;padding:8px;border-bottom:1px solid #e1dfdd} th{background:#f3f2f1}
 .note{background:#fff4e5;border:1px solid #ffe2b8;padding:12px;border-radius:8px;margin-top:16px}
</style></head><body>
 <h1>CivicFlow outcome report</h1>
 <p class="muted">Bengaluru pilot · generated ${esc(v.generatedAt.slice(0, 10))} · numbers are rounded to the nearest ${SMALL_COUNT}, counts of 1–4 are shown as “fewer than ${SMALL_COUNT}”, and a breakdown is shown only once none of its counts is between 1 and 4</p>
 <div class="note">${esc(v.note)}</div>
 <h2>From report to outcome</h2>
 <table><tbody>${Object.entries(v.funnel).map(([k, n]) => `<tr><td>${esc(funnelLabels[k])}</td><td>${esc(n)}</td></tr>`).join('')}</tbody></table>
 <h2>Latest citizen-reported outcome (filed reports)</h2>
 ${!v.latestOutcomes ? withheld : `<table><tbody>${Object.entries(v.latestOutcomes).map(([k, n]) => `<tr><td>${esc(k)}</td><td>${esc(n)}</td></tr>`).join('')}</tbody></table>`}
 <p class="muted">Median days from filing to first citizen-reported fix: ${v.medianDaysToFirstReportedFix === null ? `not enough dated cases yet (needs ${SMALL_COUNT})` : esc(v.medianDaysToFirstReportedFix)}</p>
 ${table('By issue type', v.byIssueType)}
 ${table('By city corporation', v.byCorporation)}
</body></html>`;
}

if (require.main === module) {
  (async () => {
    const htmlAt = process.argv.indexOf('--html');
    const out = htmlAt > -1 ? process.argv[htmlAt + 1] : null;
    if (htmlAt > -1 && !out) throw new Error('Give a file name after --html');
    const rows = await prisma.complaint.findMany({
      select: { id: true, status: true, official_reference: true, category: { select: { name_en: true } }, local_body: { select: { name: true } }, status_history: { select: { status: true, timestamp: true } } },
    });
    const cases: Case[] = rows.map(c => ({ id: c.id, status: c.status, official_reference: c.official_reference, category: c.category.name_en, corporation: c.local_body?.name ?? null, status_history: c.status_history }));
    const events = cases.length ? await prisma.auditLog.findMany({ where: { entity: 'complaint', entity_id: { in: cases.map(c => c.id) }, action: 'citizen_follow_up' }, select: { entity_id: true, metadata: true, created_at: true } }) : [];
    const report = buildOutcomeReport(cases, events);
    if (out) { fs.writeFileSync(out, renderOutcomeHtml(report)); console.log(`Wrote ${out}`); }
    else console.log(JSON.stringify(publicView(report), null, 2));
  })().catch(() => { console.error('Could not build the outcome report'); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}
