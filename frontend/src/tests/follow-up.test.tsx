import {MemoryRouter} from 'react-router-dom';
import React from 'react';
import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import '../i18n';
import {FollowUp} from '../features/complaints/FollowUp';
import * as service from '../services/api';
describe('citizen follow-up',()=>{it('saves citizen observations with idempotency and keeps the pack separate from unsaved edits',async()=>{
 const post=vi.spyOn(service,'apiRequest').mockImplementation(async()=>({success:true,data:{text:'Saved reference sample-ref'}}));const refreshed=vi.fn().mockResolvedValue(undefined);
 render(<MemoryRouter><FollowUp complaint={{id:'sample',civicflow_id:'CF-SAMPLE',description:'Original observation',official_reference:'sample-ref',follow_ups:[]}} onSaved={refreshed}/></MemoryRouter>);
 fireEvent.change(screen.getByRole('textbox',{name:'Your update'}),{target:{value:'Still blocked'}});
 fireEvent.click(screen.getByRole('button',{name:'Save my update'}));
 await waitFor(()=>expect(refreshed).toHaveBeenCalled());
 expect(post).toHaveBeenCalledWith('/complaints/sample/follow-ups',expect.objectContaining({method:'POST',headers:{'Idempotency-Key':expect.any(String)},body:JSON.stringify({outcome:'STILL_THERE',notes:'Still blocked',reminderOptIn:false})}));
 expect((screen.getByRole('textbox',{name:'Follow-up summary — reported by you'}) as HTMLTextAreaElement).value).toContain('sample-ref');
 vi.restoreAllMocks();
});});
