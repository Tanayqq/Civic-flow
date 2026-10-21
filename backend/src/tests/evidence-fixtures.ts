// SAMPLE-only evidence for local tests. These assertions do not verify real channels or owners.
export const reviewedEvidence = (officialUrl = 'https://official.example.invalid/SAMPLE') => ({
  active: true,
  identity_status: 'VERIFIED',
  intake_scope_status: 'VERIFIED',
  ownership_status: 'VERIFIED',
  official_url_checked: officialUrl,
  page_loaded_ok: true,
  coverage_statement: 'SAMPLE evidence explicitly accepts this issue and area.',
  ownership_statement: 'SAMPLE evidence explicitly identifies maintenance ownership.',
  date_checked: '2026-10-19',
  reviewer: 'Sample Reviewer',
  evidence_ref: 'SAMPLE local test evidence',
});
