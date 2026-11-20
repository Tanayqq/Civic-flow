import React from 'react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import '../i18n';
import {NearbyCases} from '../features/review/NearbyCases';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('offers follow-up and continue without blocking and records only an event name',async()=>{const f=vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({data:{nearby:[{id:'own-case',name_en:'Road hazard',status:'FILED_BY_CITIZEN',created_at:'2026-10-20'}]}})} as Response);render(<MemoryRouter><NearbyCases lat={13} lng={77}/></MemoryRouter>);expect(await screen.findByRole('link',{name:'Add a follow-up'})).toHaveAttribute('href','/complaints/own-case#followup-notes');fireEvent.click(screen.getByRole('button',{name:'Continue with a different issue'}));expect(screen.queryByText('You have reported something nearby')).not.toBeInTheDocument();expect(f.mock.calls[f.mock.calls.length-1]?.[1]?.body).toBe(JSON.stringify({event:'nearby_continue'}));});
it('does not display a blocking error when nearby lookup fails',async()=>{vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('offline'));const {container}=render(<MemoryRouter><NearbyCases lat={13} lng={77}/></MemoryRouter>);expect(container).toBeEmptyDOMElement();});
