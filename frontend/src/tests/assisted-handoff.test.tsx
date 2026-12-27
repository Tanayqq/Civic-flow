import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n';
import { HandoffView } from '../features/handoff/HandoffView';
import { api } from '../services/api';
const samplePackage={channelId:'SAMPLE-channel',channelName:'SAMPLE intake',authorityName:'SAMPLE intake',method:'manual',canOpen:true,channelVerified:true,identityStatus:'VERIFIED',intakeScopeStatus:'VERIFIED',ownershipStatus:'NOT_ESTABLISHED',demoData:false,channelUrl:'https://official.example.invalid/SAMPLE',fullText:'Confirmed facts — ಕನ್ನಡ',resolutionType:'OFFICIAL_INTAKE_CHANNEL',instructions:[]};
const result=(changes:any={})=>({success:true,data:{complaintStatus:'READY_TO_FILE',handoffOpened:false,handoffPackage:{...samplePackage,...changes},channels:[]}});
const mount=(production?:boolean)=>render(<MemoryRouter initialEntries={['/handoff/SAMPLE-complaint']}><Routes><Route path="/handoff/:id" element={<HandoffView isProduction={production}/>}/></Routes></MemoryRouter>);
const hideShow=()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});fireEvent(document,new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});fireEvent(document,new Event('visibilitychange'));};
describe('server-backed assisted filing',()=>{
 beforeEach(()=>{vi.restoreAllMocks();sessionStorage.clear();i18n.changeLanguage('en');vi.spyOn(api,'getHandoff').mockResolvedValue(result());vi.spyOn(api,'recordHandoffOpened').mockResolvedValue({success:true,data:{complaint:{status:'READY_TO_FILE'},handoffPackage:samplePackage}});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue(undefined)}});});
 it.each([undefined,'UNVERIFIED','CONFLICTING','NOT_ESTABLISHED'])('legacy verification cannot enable links when identity is %s',async status=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({identityStatus:status,channelVerified:true,canOpen:true}));mount();await screen.findByRole('textbox',{name:'Complaint text'});expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'Copy and open SAMPLE intake'})).not.toBeInTheDocument();
 });
 it.each(['UNVERIFIED','CONFLICTING','NOT_ESTABLISHED'])('verified identity does not claim intake scope when scope is %s',async status=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({intakeScopeStatus:status}));mount();expect(await screen.findByTestId('identity-only-handoff-notice')).toHaveTextContent('Only the channel identity is verified');expect(screen.queryByTestId('intake-handoff-notice')).not.toBeInTheDocument();expect(screen.getByTestId('handoff-channel-link')).toBeInTheDocument();
 });
 it('requires verified ownership before naming a responsible authority',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({resolutionType:'CONFIRMED_AUTHORITY',intakeScopeStatus:'NOT_ESTABLISHED',ownershipStatus:'NOT_ESTABLISHED'}));mount();await screen.findByRole('textbox',{name:'Complaint text'});expect(screen.queryByText('Responsible authority: SAMPLE intake')).not.toBeInTheDocument();
 });
 it('shows responsible wording only with explicit verified ownership',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({resolutionType:'CONFIRMED_AUTHORITY',ownershipStatus:'VERIFIED'}));mount();expect(await screen.findByText('Responsible authority: SAMPLE intake')).toBeInTheDocument();
 });
 it('requires an explicit citizen-reported region before fetching local filing choices',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue({success:true,data:{...result({channelId:null,canOpen:false}).data,channels:[],directoryRegions:['Bengaluru']}});
   mount();
   const choice=await screen.findByRole('checkbox',{name:'My issue is in Bengaluru (reported by me).'});
   expect(choice).not.toBeChecked();
   expect(screen.queryByTestId('identity-only-channel-link')).not.toBeInTheDocument();
   fireEvent.click(choice);
   await waitFor(()=>expect(api.getHandoff).toHaveBeenLastCalledWith('SAMPLE-complaint',undefined,'en',expect.any(AbortSignal),'Bengaluru'));
 });
 it.each([['en','My issue is in India, in a place not listed here (reported by me).'],['kn','ನನ್ನ ಸಮಸ್ಯೆ ಭಾರತದಲ್ಲಿ, ಇಲ್ಲಿ ಪಟ್ಟಿ ಮಾಡದ ಸ್ಥಳದಲ್ಲಿದೆ (ನಾನು ತಿಳಿಸಿದ್ದು).']])('offers the national choice in %s and requests it only when ticked',async(lang,label)=>{
   await i18n.changeLanguage(lang);
   vi.mocked(api.getHandoff).mockResolvedValue({success:true,data:{...result({channelId:null,canOpen:false}).data,channels:[],directoryRegions:['Bengaluru','India']}});
   mount();
   const choice=await screen.findByRole('checkbox',{name:label});
   expect(choice).not.toBeChecked();
   fireEvent.click(choice);
   await waitFor(()=>expect(api.getHandoff).toHaveBeenLastCalledWith('SAMPLE-complaint',undefined,lang,expect.any(AbortSignal),'India'));
 });
 it('offers the selected Bengaluru citizen system without claiming ownership or category acceptance',async()=>{
   const name='Bengaluru — Namma Bengaluru (Sahaaya 2.0)';
   vi.mocked(api.getHandoff).mockResolvedValue(result({channelName:name,authorityName:'',channelUrl:'https://nammabengaluru.org.in/login',citizenChoice:true,resolutionType:'NEEDS_MANUAL_CHECK',intakeScopeStatus:'NOT_ESTABLISHED',ownershipStatus:'NOT_ESTABLISHED',instructions:['Check the official system accepts your location and issue before filing.']}));
   mount();
   expect(await screen.findByTestId('identity-only-channel-link')).toHaveAttribute('href','https://nammabengaluru.org.in/login');
   expect(screen.getByTestId('identity-only-channel-link')).toHaveTextContent('Open '+name);
   expect(screen.getByText('Check the official system accepts your location and issue before filing.')).toBeInTheDocument();
   expect(screen.queryByTestId('intake-handoff-notice')).not.toBeInTheDocument();
 });
 it('shows a prominent named identity-only link without intake or ownership claims',async()=>{
   const name="RailMadad (Indian Railways’ official complaint system)";
   vi.mocked(api.getHandoff).mockResolvedValue(result({channelName:name,authorityName:'',citizenChoice:true,resolutionType:'NEEDS_MANUAL_CHECK',intakeScopeStatus:'NOT_ESTABLISHED',ownershipStatus:'NOT_ESTABLISHED'}));
   mount();
   const link=await screen.findByTestId('identity-only-channel-link');
   expect(link).toHaveTextContent('Open '+name);expect(link).toHaveAttribute('href',samplePackage.channelUrl);expect(link).toHaveAttribute('rel','noopener noreferrer');
   expect(screen.queryByTestId('intake-handoff-notice')).not.toBeInTheDocument();
   expect(screen.getByTestId('identity-only-handoff-notice')).toHaveTextContent('Acceptance of this issue and responsibility for maintenance have not been established');
 });
 it('explains that the citizen must choose an available identity link instead of claiming none exists',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue({success:true,data:{...result({canOpen:false,channelId:null,identityStatus:null}).data,channels:[{channelId:'SAMPLE-channel',name:'SAMPLE official system',demoData:false}]}});
   mount();await screen.findByRole('textbox',{name:'Complaint text'});
   expect(screen.getByText(/Choose a verified official system above/)).toBeInTheDocument();
   expect(screen.queryByText('No verified filing link is available')).not.toBeInTheDocument();
   expect(screen.queryByTestId('identity-only-channel-link')).not.toBeInTheDocument();
 });
 it('labels sample packages in development with a safety reminder',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({demoData:true}));mount(false);expect(await screen.findByTestId('handoff-demo-banner')).toHaveTextContent('DEMO DATA — not verified');expect(screen.getByText(/Do not approach hazards/)).toHaveTextContent('appropriate official emergency channel');
 });
 it('never renders sample text, photos, or channels in production',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue({...result({demoData:true,photo:{evidenceId:'SAMPLE-photo'}}),data:{...result({demoData:true}).data,channels:[{channelId:'SAMPLE',name:'SAMPLE demo channel',demoData:true}]}});mount(true);await screen.findByText('No verified filing package is available. Your saved draft is preserved.');expect(screen.queryByTestId('handoff-demo-banner')).not.toBeInTheDocument();expect(screen.queryByRole('textbox',{name:'Complaint text'})).not.toBeInTheDocument();expect(screen.queryByText('SAMPLE demo channel')).not.toBeInTheDocument();expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();
 });
 it('loads saved server text and ignores forged session storage links',async()=>{sessionStorage.setItem('current_handoff',JSON.stringify({handoffPackage:{channelVerified:true,identityStatus:'VERIFIED',intakeScopeStatus:'VERIFIED',ownershipStatus:'NOT_ESTABLISHED',demoData:false,channelUrl:'https://forged.example.invalid'}}));mount();const box=await screen.findByRole('textbox',{name:'Complaint text'});expect(box).toHaveValue(samplePackage.fullText);expect(api.getHandoff).toHaveBeenCalledWith('SAMPLE-complaint',undefined,'en',expect.any(AbortSignal));expect(screen.getByTestId('handoff-channel-link')).toHaveAttribute('href',samplePackage.channelUrl);expect(screen.queryByText('Submitted')).not.toBeInTheDocument();});
 it('never exposes a link when the server disallows opening or loading fails',async()=>{vi.mocked(api.getHandoff).mockResolvedValue(result({canOpen:false}));mount();await screen.findByRole('textbox',{name:'Complaint text'});expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();expect(screen.getByRole('button',{name:"I've filed it"})).toBeDisabled();});
 it('explains the missing channel instead of asking the citizen to open a nonexistent link',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({canOpen:false,channelId:null,channelUrl:null}));mount();
   expect(await screen.findByText('No verified filing link is available')).toBeInTheDocument();
   expect(screen.queryByText('Open the selected official channel.')).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button',{name:'Copy Formatted Summary'}));
   expect(await screen.findByText('Draft text copied. Nothing has been sent; a verified filing channel is still needed.')).toBeInTheDocument();
 });
 it('distinguishes a channel text limit from a missing channel',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({canOpen:false,maxChars:10,shortTextFitsLimit:false}));mount();
   expect(await screen.findByText('Review the complaint length before continuing to the official channel.')).toBeInTheDocument();
   expect(screen.queryByText('No verified filing link is available')).not.toBeInTheDocument();
   expect(screen.getByText('Official Filing Steps')).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button',{name:'Copy Formatted Summary'}));
   expect(await screen.findByText('Text copied. Nothing has been sent.')).toBeInTheDocument();
 });
 it('does not claim copying succeeded before clipboard resolves',async()=>{let resolve!:()=>void;vi.mocked(navigator.clipboard.writeText).mockImplementation(()=>new Promise<void>(done=>{resolve=done;}));mount();fireEvent.click(await screen.findByRole('button',{name:'Copy Formatted Summary'}));expect(screen.queryByText('Copied. Paste it in the complaint box.')).not.toBeInTheDocument();await act(async()=>resolve());expect(screen.getByText('Copied. Paste it in the complaint box.')).toBeInTheDocument();expect(navigator.clipboard.writeText).toHaveBeenCalledWith(samplePackage.fullText);});
 it('provides selectable text when clipboard permission is denied',async()=>{vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('denied'));mount();fireEvent.click(await screen.findByRole('button',{name:'Copy Formatted Summary'}));fireEvent.click(await screen.findByRole('button',{name:'Select all'}));const box=screen.getByRole('textbox',{name:'Complaint text'}) as HTMLTextAreaElement;expect(box.selectionStart).toBe(0);expect(box.selectionEnd).toBe(samplePackage.fullText.length);expect(screen.queryByText('Copied. Paste it in the complaint box.')).not.toBeInTheDocument();});
 it('opens synchronously before clipboard completion and records only an attempt',async()=>{const replace=vi.fn();const tab={opener:window,document:document.implementation.createHTMLDocument(),location:{replace}};vi.spyOn(window,'open').mockReturnValue(tab as unknown as Window);vi.mocked(navigator.clipboard.writeText).mockReturnValue(new Promise(()=>{}));mount();fireEvent.click(await screen.findByRole('button',{name:'Copy and open SAMPLE intake'}));expect(window.open).toHaveBeenCalledWith('about:blank','_blank');expect(tab.opener).toBeNull();expect(replace).not.toHaveBeenCalled();await waitFor(()=>expect(api.recordHandoffOpened).toHaveBeenCalledWith('SAMPLE-complaint',{channelId:'SAMPLE-channel',lang:'en',consent:true,reminderOptIn:false},expect.any(String)));await waitFor(()=>expect(replace).toHaveBeenCalledWith(samplePackage.channelUrl));expect(screen.queryByText('Filed by you—citizen-reported, not verified by the authority.')).not.toBeInTheDocument();hideShow();expect(screen.getByText('Did you file it?')).toBeInTheDocument();});
 it('offers a link when popup blocked without recording an opening',async()=>{vi.spyOn(window,'open').mockReturnValue(null);mount();fireEvent.click(await screen.findByRole('button',{name:'Copy and open SAMPLE intake'}));expect(await screen.findByText(/browser blocked the new tab/)).toBeInTheDocument();expect(api.recordHandoffOpened).not.toHaveBeenCalled();expect(screen.getByTestId('handoff-channel-link')).toBeInTheDocument();});
 it('restores the server opening record after reload, then explicitly records citizen filing and reference',async()=>{vi.mocked(api.getHandoff).mockResolvedValue({...result(),data:{...result().data,handoffOpened:true}});vi.spyOn(api,'markFiled').mockResolvedValue({success:true});vi.spyOn(api,'addReference').mockResolvedValue({success:true});mount();const button=await screen.findByRole('button',{name:"I've filed it"});await waitFor(()=>expect(button).toBeEnabled());expect(api.markFiled).not.toHaveBeenCalled();fireEvent.click(button);await screen.findByText('Filed by you—citizen-reported, not verified by the authority.');fireEvent.change(screen.getByRole('textbox',{name:'Official reference number (optional, reported by you)'}),{target:{value:'SAMPLE-REF'}});fireEvent.click(screen.getByRole('button',{name:'Save Reference'}));await waitFor(()=>expect(api.addReference).toHaveBeenCalledWith('SAMPLE-complaint','SAMPLE-REF'));});
 it('does not prompt on unrelated tab switching without a recorded attempt',async()=>{mount();await screen.findByRole('textbox',{name:'Complaint text'});hideShow();expect(screen.queryByText('Did you file it?')).not.toBeInTheDocument();});
 it('uses the short server version and labels a citizen-selected channel honestly',async()=>{vi.mocked(api.getHandoff).mockResolvedValue(result({shortText:'Short confirmed facts',maxChars:100,shortTextFitsLimit:true,citizenChoice:true,resolutionType:'NEEDS_MANUAL_CHECK'}));mount();expect(await screen.findByRole('checkbox',{name:'Use the shorter version'})).toBeChecked();expect(screen.getByRole('textbox',{name:'Complaint text'})).toHaveValue('Short confirmed facts');expect(screen.getByText(/Your choice—not confirmed by CivicFlow/)).toBeInTheDocument();});
 it('rejects unsafe endpoints even if malformed server flags permit them',async()=>{vi.mocked(api.getHandoff).mockResolvedValue(result({channelUrl:'javascript:alert(1)'}));mount();await screen.findByRole('textbox',{name:'Complaint text'});expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();});
 it('blocks all official actions after package load fails instead of reviving a cached link',async()=>{vi.mocked(api.getHandoff).mockRejectedValue(new Error('offline'));sessionStorage.setItem('current_handoff',JSON.stringify({handoffPackage:samplePackage}));mount();expect(await screen.findByRole('alert')).toHaveTextContent('Could not load a verified filing package');expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:/Copy and open/})).not.toBeInTheDocument();});
 it('fetches private photos only through the authenticated evidence route and offers file sharing',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({photo:{evidenceId:'SAMPLE-evidence',mimeType:'image/jpeg',filename:'ignored.jpg'}}));
   vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(new Blob(['SAMPLE photo'],{type:'image/jpeg'}),{status:200,headers:{'Content-Type':'image/jpeg'}}));
   Object.defineProperty(navigator,'canShare',{configurable:true,value:vi.fn().mockReturnValue(true)});Object.defineProperty(navigator,'share',{configurable:true,value:vi.fn().mockResolvedValue(undefined)});
   mount();fireEvent.click(await screen.findByRole('button',{name:'Share photo'}));expect(fetch).toHaveBeenCalledWith('/api/evidence/SAMPLE-evidence/content',{credentials:'include',signal:expect.any(AbortSignal)});expect(navigator.share).toHaveBeenCalledWith({files:[expect.any(File)]});expect(screen.queryByText('Filed by you—citizen-reported, not verified by the authority.')).not.toBeInTheDocument();
 });
 it('keeps retry available for failed photo loading without claiming a completed download',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({photo:{evidenceId:'SAMPLE-evidence'}}));vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('unavailable',{status:503}));mount();expect(await screen.findByRole('button',{name:'Reload photo'})).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Save photo'})).not.toBeInTheDocument();
 });
 it('preserves Kannada server text when copying in Kannada',async()=>{
   await i18n.changeLanguage('kn');vi.mocked(api.getHandoff).mockResolvedValue(result({fullText:'ರಸ್ತೆಯ ಹಾನಿಯ ದೂರು — ಕನ್ನಡ'}));mount();fireEvent.click(await screen.findByRole('button',{name:i18n.t('handoff.copySummary')}));await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ರಸ್ತೆಯ ಹಾನಿಯ ದೂರು — ಕನ್ನಡ'));expect(api.getHandoff).toHaveBeenCalledWith('SAMPLE-complaint',undefined,'kn',expect.any(AbortSignal));
 });
 it('discards a late package after switching language',async()=>{
   let finishOld!:(value:any)=>void;vi.mocked(api.getHandoff).mockImplementationOnce(()=>new Promise(done=>{finishOld=done;})).mockResolvedValue(result({fullText:'ಕನ್ನಡದಲ್ಲಿ ಹೊಸ ದೂರು'}));mount();
   await act(async()=>{await i18n.changeLanguage('kn');});expect(await screen.findByRole('textbox',{name:i18n.t('handoff.complaintText')})).toHaveValue('ಕನ್ನಡದಲ್ಲಿ ಹೊಸ ದೂರು');
   await act(async()=>{finishOld(result({fullText:'STALE English complaint',channelUrl:'https://stale.example.invalid'}));});expect(screen.getByRole('textbox',{name:i18n.t('handoff.complaintText')})).toHaveValue('ಕನ್ನಡದಲ್ಲಿ ಹೊಸ ದೂರು');expect(screen.getByTestId('handoff-channel-link')).toHaveAttribute('href',samplePackage.channelUrl);
 });
 it('closes the reserved tab without external navigation when current channel verification is revoked',async()=>{
   const replace=vi.fn(),close=vi.fn();vi.spyOn(window,'open').mockReturnValue({opener:window,document:document.implementation.createHTMLDocument(),location:{replace},close} as unknown as Window);vi.mocked(api.recordHandoffOpened).mockRejectedValue(new Error('revoked'));
   mount();fireEvent.click(await screen.findByRole('button',{name:'Copy and open SAMPLE intake'}));await waitFor(()=>expect(close).toHaveBeenCalled());expect(replace).not.toHaveBeenCalled();expect(screen.getByRole('alert')).toHaveTextContent('opening attempt could not be saved');expect(screen.getByRole('button',{name:"I've filed it"})).toBeDisabled();
 });
 it('uses an explicit same-tab retry after popup blocking instead of opening a second popup',async()=>{
   vi.spyOn(window,'open').mockReturnValue(null);vi.spyOn(console,'error').mockImplementation(()=>{});mount();fireEvent.click(await screen.findByRole('button',{name:'Copy and open SAMPLE intake'}));fireEvent.click(screen.getByTestId('handoff-channel-link'));await waitFor(()=>expect(api.recordHandoffOpened).toHaveBeenCalledTimes(1));expect(window.open).toHaveBeenCalledTimes(1);await screen.findByText('Official channel opening recorded. Nothing has been filed by CivicFlow.');
 });
 it('stages a native phone link only after the server revalidates it, without prefill or an unsolicited call',async()=>{
   vi.spyOn(api,'markFiled').mockResolvedValue({success:true});vi.mocked(api.getHandoff).mockResolvedValue(result({method:'phone',channelUrl:'tel:12345'}));vi.mocked(api.recordHandoffOpened).mockResolvedValue({success:true,data:{complaint:{status:'READY_TO_FILE'},handoffPackage:{...samplePackage,method:'phone',channelUrl:'tel:12345'}}});vi.spyOn(window,'open').mockReturnValue(null);mount();expect(screen.queryByTestId('handoff-native-link')).not.toBeInTheDocument();fireEvent.click(await screen.findByRole('button',{name:'Prepare call to 12345 – SAMPLE intake'}));expect(await screen.findByTestId('handoff-native-link')).toHaveAttribute('href','tel:12345');expect(screen.getByTestId('handoff-native-link')).toHaveTextContent('Call 12345 now');expect(screen.getAllByRole('link',{name:/Call 12345/})).toHaveLength(1);expect(navigator.clipboard.writeText).not.toHaveBeenCalled();expect(window.open).not.toHaveBeenCalled();expect(api.markFiled).not.toHaveBeenCalled();
 });
 it('shows the official-system identity without promising an assigned owner or subtype',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({method:'official_intake',intakeScopeStatus:'NOT_ESTABLISHED',instructions:['SAMPLE: Select Station and choose the category there.']}));mount();
   expect(await screen.findByTestId('identity-only-handoff-notice')).toHaveTextContent('Only the channel identity is verified');
   expect(screen.queryByText(/the channel assigns the complaint/)).not.toBeInTheDocument();
   expect(screen.getByTestId('handoff-channel-link')).toHaveAttribute('href',samplePackage.channelUrl);
 });

 it('copies the form-compatible variant and keeps the complete original accessible',async()=>{
   vi.mocked(api.getHandoff).mockResolvedValue(result({method:'official_intake',formText:'SAMPLE form compatible text',shortText:'STALE unadapted short text',fullText:'SAMPLE original: 13, 77 & map'}));mount();
   expect(await screen.findByRole('textbox',{name:'Complaint text'})).toHaveValue('SAMPLE form compatible text');
   fireEvent.click(screen.getByRole('button',{name:'Copy Formatted Summary'}));
   await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenCalledWith('SAMPLE form compatible text'));
   expect(screen.getByText('SAMPLE original: 13, 77 & map')).toBeInTheDocument();
 });

});

it('copies an individual official field rather than the whole package',async()=>{
 vi.spyOn(api,'getHandoff').mockResolvedValue(result({filingFields:[{label:'Grievance address',value:'Sample road'}],filingGuidance:'Check the official map'}));
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue(undefined)}});
 mount();fireEvent.click(await screen.findByRole('button',{name:'Copy Grievance address'}));
 await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Sample road'));
 expect(screen.getByRole('textbox',{name:'Grievance address'})).toHaveValue('Sample road');
});
it('shows a per-field kit for a web portal without empty guidance and copies each field separately',async()=>{
 vi.spyOn(api,'getHandoff').mockResolvedValue(result({filingFields:[{label:'Subject',value:'Waste – Bus stop'},{label:'Landmark',value:'Bus stop'}],filingGuidance:null}));
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:vi.fn().mockResolvedValue(undefined)}});
 mount();fireEvent.click(await screen.findByRole('button',{name:'Copy Subject'}));
 await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Waste – Bus stop'));
 fireEvent.click(screen.getByRole('button',{name:'Copy Landmark'}));
 await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith('Bus stop'));
 const kit=screen.getByRole('heading',{name:'Your official filing kit'}).parentElement!;
 expect(kit.querySelectorAll('p')).toHaveLength(0);
});
