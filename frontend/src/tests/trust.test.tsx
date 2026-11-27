import React from 'react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,waitFor,cleanup,fireEvent} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import '../i18n';
import {TrustView} from '../features/privacy/TrustView';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('trust contact and self-service',()=>{
 it('explains partial photo cleanup and leaves deletion available for retry',async()=>{
  const onDeleted=vi.fn();
  vi.spyOn(globalThis,'fetch').mockImplementation(async (_url,options)=>({ok:options?.method!=='DELETE',status:options?.method==='DELETE'?503:200,json:async()=>options?.method==='DELETE'?{error:{code:'ACCOUNT_PHOTO_DELETE_FAILED'}}:{data:{contactEmail:null}}}) as Response);
  render(<MemoryRouter><TrustView signedIn onDeleted={onDeleted}/></MemoryRouter>);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button',{name:'Delete my data'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Some photos could not be removed yet, so your account is still open.');
  expect(onDeleted).not.toHaveBeenCalled();
  expect(screen.getByRole('button',{name:'Delete my data'})).toBeEnabled();
 });
 it('confirms a completed deletion',async()=>{
  vi.spyOn(globalThis,'fetch').mockImplementation(async (_url,options)=>({ok:true,status:200,json:async()=>options?.method==='DELETE'?{success:true}:{data:{contactEmail:null}}}) as Response);
  const Harness=()=>{const [signedIn,setSignedIn]=React.useState(true);return <TrustView signedIn={signedIn} onDeleted={()=>setSignedIn(false)}/>;};
  render(<MemoryRouter><Harness/></MemoryRouter>);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button',{name:'Delete my data'}));
  expect(await screen.findByRole('status')).toHaveTextContent('Your account, reports and current photos have been deleted.');
 });
 it('explicitly says no address and offers both in-app actions',async()=>{vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({data:{contactEmail:null}})} as Response);render(<MemoryRouter><TrustView signedIn/></MemoryRouter>);expect(await screen.findByText(/We have not set up a contact email yet/)).toBeInTheDocument();expect(screen.getByRole('button',{name:'Download my data'})).toBeEnabled();expect(screen.getByRole('button',{name:'Delete my data'})).toBeDisabled();expect(screen.queryByRole('link',{name:/@/})).not.toBeInTheDocument();});
 it('uses the server-configured address',async()=>{vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,json:async()=>({data:{contactEmail:'privacy@example.test'}})} as Response);render(<MemoryRouter><TrustView/></MemoryRouter>);expect(await screen.findByRole('link',{name:'privacy@example.test'})).toHaveAttribute('href','mailto:privacy@example.test');expect(screen.queryByText(/We have not set up a contact email yet/)).not.toBeInTheDocument();});
 it('does not mistake a failed request for an empty configuration',async()=>{vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('offline'));render(<MemoryRouter><TrustView/></MemoryRouter>);await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('could not check'));expect(screen.queryByText(/We have not set up a contact email yet/)).not.toBeInTheDocument();});
});
