import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import '../i18n';
import { ReviewView } from '../features/review/ReviewView';
import { api } from '../services/api';
import { saveComplaintDraft } from '../services/save-complaint-draft';
vi.mock('../services/save-complaint-draft', () => ({saveComplaintDraft:vi.fn()}));
describe('Save draft with unavailable verified authority data', () => {
 beforeEach(() => {
  vi.restoreAllMocks(); vi.mocked(saveComplaintDraft).mockReset(); sessionStorage.clear();
  sessionStorage.setItem('current_description','A test issue description');
  sessionStorage.setItem('current_evidence',JSON.stringify({image:'data:image/jpeg;base64,/9j/AA==',isLiveCaptured:false,gpsLat:13.34,gpsLng:77.1,locationSource:'map_pin'}));
  vi.spyOn(api,'getCategories').mockResolvedValue({data:{categories:[{category_id:'cat-garbage',code:'garbage_dumping',name_en:'Garbage',name_kn:'Garbage'}]}});
  vi.spyOn(api,'resolveAuthority').mockRejectedValue(Object.assign(new Error('unavailable'),{code:'NO_AUTHORITIES_CONFIGURED'}));
 });
 it('saves the real photo and confirmed Tumkur coordinates without requesting handoff', async () => {
  vi.mocked(saveComplaintDraft).mockResolvedValue({id:'draft-1',status:'DRAFT'});
  const prepare=vi.spyOn(api,'prepareHandoff');
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
  expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled();
  fireEvent.click(screen.getByTestId('save-draft-button'));
  await screen.findByTestId('saved-draft-notice');
  expect(saveComplaintDraft).toHaveBeenCalledWith(expect.objectContaining({locationLat:13.34,locationLng:77.1,wardSource:'unknown'}),expect.objectContaining({image:'data:image/jpeg;base64,/9j/AA==',locationSource:'map_pin'}));
  expect(prepare).not.toHaveBeenCalled();
 });
 it('opens assisted options for a manual-check draft only after its photo is saved', async () => {
  vi.mocked(saveComplaintDraft).mockResolvedValue({id:'manual-draft',status:'DRAFT'});
  const prepare=vi.spyOn(api,'prepareHandoff');
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('prepare-package-button'));
  await waitFor(()=>expect(window.location.pathname).toBe('/handoff/manual-draft'));
  expect(prepare).not.toHaveBeenCalled();
 });
 it('identifies an expired session without claiming the draft was saved', async () => {
  vi.mocked(saveComplaintDraft).mockRejectedValue(Object.assign(new Error('private details'),{status:401}));
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('save-draft-button'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your sign-in has expired or is unavailable');
  expect(screen.queryByTestId('saved-draft-notice')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Sign In'}));
  expect(window.location.pathname).toBe('/login');
  expect(sessionStorage.getItem('current_description')).toBe('A test issue description');
  expect(JSON.parse(sessionStorage.getItem('current_analysis')!).classification.category).toBe('garbage_dumping');
 });
 it('rejects a too-short description before attempting persistence', async () => {
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
  fireEvent.change(screen.getByTestId('description-input'), {target:{value:'abc'}});
  fireEvent.click(screen.getByTestId('save-draft-button'));
  expect(await screen.findByRole('alert')).toHaveTextContent('at least 5 characters');
  expect(saveComplaintDraft).not.toHaveBeenCalled();
 });
 it('keeps station lookup optional while allowing the national handoff', async () => {
  vi.mocked(api.resolveAuthority).mockResolvedValue({data:{resolved:false,resolution_type:'NEEDS_MANUAL_CHECK',questions:[{id:'premises',text:{en:'Where is the issue?',kn:'Where?'},options:[{value:'railway_station',en:'Inside an Indian Railways station',kn:'Station',requires_station_confirmation:true}]}]}});
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  fireEvent.change(await screen.findByTestId('routing-question-premises'),{target:{value:'railway_station'}});
  expect(await screen.findByText('Optional: look up a reviewed station')).toBeInTheDocument();
  const optional=screen.getByText('Optional: look up a reviewed station').closest('details');
  expect(optional).not.toHaveAttribute('open');
  await waitFor(()=>expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled());
 });
 it('does not claim draft/photo saved after upload failure'  , async () => {
  vi.mocked(saveComplaintDraft).mockRejectedValue(new Error('upload failed'));
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('save-draft-button'));
  await screen.findByRole('alert');
  expect(screen.queryByTestId('saved-draft-notice')).not.toBeInTheDocument();
 });
 it('locks the landmark while a save is pending so the saved value cannot drift', async () => {
  let finish!: (value: any) => void;
  vi.mocked(saveComplaintDraft).mockImplementation(() => new Promise(resolve => { finish=resolve; }));
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
  const landmark=screen.getByLabelText('Nearby landmark (optional)');
  fireEvent.change(landmark,{target:{value:'Gate 1'}});
  fireEvent.click(screen.getByTestId('save-draft-button'));
  await waitFor(()=>expect(landmark).toBeDisabled());
  finish({id:'draft-1',status:'DRAFT'});
  await screen.findByTestId('saved-draft-notice');
  expect(landmark).not.toBeDisabled();
  expect(saveComplaintDraft).toHaveBeenCalledWith(expect.objectContaining({landmark:'Gate 1'}),expect.anything());
 });
 it('waits for photo persistence before requesting official preparation', async () => {
  vi.mocked(api.resolveAuthority).mockResolvedValue({data:{resolution_type:'CONFIRMED_AUTHORITY',resolved:true,routing_confidence:'HIGH',authority:{id:'verified-authority'}}});
  let finish!: (value: any) => void;
  vi.mocked(saveComplaintDraft).mockImplementation(() => new Promise(resolve => { finish=resolve; }));
  const prepare=vi.spyOn(api,'prepareHandoff').mockResolvedValue({data:{handoffPackage:{}}});
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('prepare-package-button'));
  expect(saveComplaintDraft).toHaveBeenCalled();
  expect(prepare).not.toHaveBeenCalled();
  finish({id:'draft-finalized',status:'DRAFT'});
  await waitFor(()=>expect(prepare).toHaveBeenCalledWith('draft-finalized'));
 });

 it('keeps saved draft confirmation and reports handoff failure separately', async () => {
  vi.mocked(api.resolveAuthority).mockResolvedValue({data:{resolution_type:'CONFIRMED_AUTHORITY',resolved:true,routing_confidence:'HIGH',authority:{id:'verified-authority'}}});
  vi.mocked(saveComplaintDraft).mockResolvedValue({id:'saved-before-handoff',status:'DRAFT'});
  vi.spyOn(api,'prepareHandoff').mockRejectedValue(new Error('routing unavailable'));
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('prepare-package-button'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draft and photo saved, but the filing handoff could not be prepared');
  expect(screen.getByTestId('saved-draft-notice')).toBeInTheDocument();
  expect(screen.getByRole('alert')).not.toHaveTextContent('Could not finish saving');
 });

 it('opens assisted filing instead of an error when only a phone/WhatsApp channel exists', async () => {
  vi.mocked(api.resolveAuthority).mockResolvedValue({data:{resolution_type:'CONFIRMED_AUTHORITY',resolved:true,routing_confidence:'HIGH',authority:{id:'verified-authority'}}});
  vi.mocked(saveComplaintDraft).mockResolvedValue({id:'phone-channel-draft',status:'DRAFT'});
  vi.spyOn(api,'prepareHandoff').mockRejectedValue(Object.assign(new Error('No verified filing channel'),{status:409,code:'CHANNEL_NOT_VERIFIED'}));
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('prepare-package-button'));
  await waitFor(()=>expect(window.location.pathname).toBe('/handoff/phone-channel-draft'));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
 });

 it('reports partial persistence honestly when the draft exists but photo storage fails', async () => {
  vi.mocked(saveComplaintDraft).mockRejectedValue(Object.assign(new Error('private storage details'), {complaintId:'partial-draft',code:'EVIDENCE_STORAGE_UNAVAILABLE'}));
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
  fireEvent.click(screen.getByTestId('save-draft-button'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draft saved; photo storage is unavailable');
  expect(screen.getByRole('alert')).not.toHaveTextContent('private storage details');
  expect(screen.queryByTestId('saved-draft-notice')).not.toBeInTheDocument();
 });

 it('keeps the restored citizen address instead of clearing it during initial lookup setup', async () => {
  sessionStorage.setItem('current_draft_address','Original citizen landmark');
  render(<BrowserRouter><ReviewView initialAnalysis={{category:'garbage_dumping',source:'model'}} /></BrowserRouter>);
  await waitFor(()=>expect(screen.getByTestId('citizen-address-input')).toHaveValue('Original citizen landmark'));
 });

});
