import { describe, it, expect } from 'vitest';
import { checkRecordErrors } from '../scripts/validate-seed-data';

const record = {channel_id:'SAMPLE-channel',verification_status:'SAMPLE' as const,
  source:'https://example.invalid/SAMPLE',verified_by:'SAMPLE fixture',supported_issue_types:['SAMPLE_issue']};
const errors = (fields:Record<string,unknown>) => checkRecordErrors('submission-channels.json',{...record,...fields},'channel_id',false);
describe('assisted-filing channel seed fields',()=>{
  it('leaves absent limits and evidence unknown instead of manufacturing verification',()=>{
    expect(errors({max_chars:null,instructions_en:null,evidence_ref:null,link_checked_at:null})).toEqual([]);
  });
  it('rejects unusable character limits and invalid field types before database writes',()=>{
    for(const max_chars of [0,-1,1.5,2147483648,'100']) expect(errors({max_chars})).not.toEqual([]);
    expect(errors({max_chars:100,instructions_en:'SAMPLE instructions'})).toEqual([]);
    expect(errors({evidence_ref:123})).not.toEqual([]);
  });
  it('rejects future or normalized-overflow dates rather than pretending a link was checked',()=>{
    for(const link_checked_at of ['2999-01-01','2026-02-30','2026-13-01','yesterday','']) expect(errors({link_checked_at})).not.toEqual([]);
    expect(errors({link_checked_at:'2020-02-29'})).toEqual([]);
  });
  it('rejects placeholder evidence and ambiguous exact labels across several categories',()=>{
    expect(errors({evidence_ref:'TODO: inspect source'})).not.toEqual([]);
    expect(errors({exact_category_label:'Unknown'})).not.toEqual([]);
    expect(errors({exact_category_label:'SAMPLE exact label',supported_issue_types:['SAMPLE_a','SAMPLE_b']})).not.toEqual([]);
    expect(errors({exact_category_label:'SAMPLE exact label',evidence_ref:'SAMPLE-review-1'})).toEqual([]);
  });
});
