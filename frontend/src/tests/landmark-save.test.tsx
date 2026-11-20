import React from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import '../i18n';
import {ComplaintDetailView} from '../features/complaints/ComplaintDetailView';
import {api} from '../services/api';
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('retains the key on an uncertain save and uses a fresh key after success',async()=>{let fail=true;const keys:string[]=[];let n=0;vi.stubGlobal('crypto',{randomUUID:()=>`key-${++n}`});const complaint={id:'local',civicflow_id:'CF-LOCAL',status:'DRAFT',landmark:'Near bakery',evidence:[],status_history:[]};vi.spyOn(api,'getComplaint').mockResolvedValue({data:{complaint}});vi.spyOn(api,'getMe').mockResolvedValue({data:{user:{id:'owner'}}});vi.spyOn(globalThis,'fetch').mockImplementation(async(input,init)=>{if(String(input).endsWith('/landmark')){keys.push((init?.headers as Record<string,string>)['Idempotency-Key']);if(fail){fail=false;throw new Error('uncertain response');}}return {ok:true,json:async()=>({data:{}})} as Response;});render(<MemoryRouter><ComplaintDetailView initialComplaint={complaint}/></MemoryRouter>);fireEvent.click(screen.getByRole('button',{name:'Save landmark'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Save landmark'}));await waitFor(()=>expect(api.getComplaint).toHaveBeenCalledTimes(1));await waitFor(()=>expect(screen.getByRole('button',{name:'Save landmark'})).toBeEnabled());fireEvent.click(screen.getByRole('button',{name:'Save landmark'}));await waitFor(()=>expect(keys).toHaveLength(3));expect(keys[0]).toBe(keys[1]);expect(keys[2]).not.toBe(keys[1]);});
