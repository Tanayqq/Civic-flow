import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '../i18n';
import { StationPicker } from '../features/review/StationPicker';
import { api } from '../services/api';
import { BrowserRouter } from 'react-router-dom';
import { HandoffView } from '../features/handoff/HandoffView';
describe('explicit reviewed station selection',()=>{
  beforeEach(()=>{vi.restoreAllMocks();vi.spyOn(api,'searchStations').mockResolvedValue({success:true,data:{stations:[{station_code:'SAMPLE',name:'SAMPLE station'}]}});});
  it('does not search while typing and requires confirmation after choosing a result',async()=>{
    const change=vi.fn();render(<StationPicker value={null} onChange={change}/>);
    fireEvent.change(screen.getByRole('textbox'),{target:{value:'SAMPLE'}});expect(api.searchStations).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Search'}));fireEvent.click(await screen.findByRole('button',{name:'SAMPLE station (SAMPLE)'}));
    expect(change).not.toHaveBeenCalledWith(expect.objectContaining({confirmed:true}));
    fireEvent.click(screen.getByRole('checkbox'));expect(change).toHaveBeenLastCalledWith({stationCode:'SAMPLE',stationName:'SAMPLE station',confirmed:true});
  });
  it('clears a selection when the search query changes',()=>{
    const change=vi.fn();render(<StationPicker value={{stationCode:'SAMPLE',stationName:'SAMPLE station',confirmed:true}} onChange={change}/>);
    fireEvent.change(screen.getByRole('textbox'),{target:{value:'OTHER'}});expect(change).toHaveBeenLastCalledWith(null);expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
  it('does not replace station identity with guesses when no reviewed results exist',async()=>{
    vi.mocked(api.searchStations).mockResolvedValue({success:true,data:{stations:[]}});render(<StationPicker value={null} onChange={vi.fn()}/>);
    fireEvent.change(screen.getByRole('textbox'),{target:{value:'Missing'}});fireEvent.click(screen.getByRole('button',{name:'Search'}));
    expect(await screen.findByRole('status')).toHaveTextContent('No matching reviewed station');
  });
  it('discards a stale search response after editing the query',async()=>{
    let resolve!:(value:any)=>void;vi.mocked(api.searchStations).mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));render(<StationPicker value={null} onChange={vi.fn()}/>);
    fireEvent.change(screen.getByRole('textbox'),{target:{value:'OLD'}});fireEvent.click(screen.getByRole('button',{name:'Search'}));
    fireEvent.change(screen.getByRole('textbox'),{target:{value:'NEW'}});await act(async()=>{resolve({data:{stations:[{station_code:'OLD',name:'Old result'}]}});});
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Old result (OLD)'})).not.toBeInTheDocument());
  });
  it('labels an intake handoff without claiming a maintenance owner or submission',()=>{
    render(<BrowserRouter><HandoffView handoffPackage={{resolutionType:'OFFICIAL_INTAKE_CHANNEL',identityStatus:'VERIFIED',intakeScopeStatus:'VERIFIED',ownershipStatus:'NOT_ESTABLISHED',canOpen:true,authorityName:'SAMPLE intake',channelVerified:true,channelUrl:'https://official.example.invalid/SAMPLE'}} /></BrowserRouter>);
    expect(screen.getByTestId('intake-handoff-notice')).toHaveTextContent('does not confirm the maintenance owner');
    expect(screen.getByTestId('intake-handoff-notice')).toHaveTextContent('Nothing has been filed by CivicFlow');
  });
});
