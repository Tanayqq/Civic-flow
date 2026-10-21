import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import '../i18n';
import { ReviewView } from '../features/review/ReviewView';
import { api } from '../services/api';
import { saveComplaintDraft } from '../services/save-complaint-draft';
vi.mock('../services/save-complaint-draft',()=>({saveComplaintDraft:vi.fn()}));
const questions=[{id:'premises',text:{en:'Where is the issue?',kn:'ಸಮಸ್ಯೆ ಎಲ್ಲಿದೆ?'},options:[
  {value:'public_road',en:'Public road',kn:'ಸಾರ್ವಜನಿಕ ರಸ್ತೆ'},
  {value:'unsure',en:'Not sure',kn:'ಖಚಿತವಿಲ್ಲ'},
]}];
const manual={resolution_type:'NEEDS_MANUAL_CHECK',resolved:false,routing_confidence:'MANUAL_CHECK',authority:null,questions,
  evidence:[],explanation_i18n:{en:'Ownership needs checking',kn:'ಮಾಲೀಕತ್ವ ಪರಿಶೀಲನೆ ಅಗತ್ಯ'}};
describe('routing clarification and honest result labels',()=>{
  beforeEach(()=>{
    vi.restoreAllMocks();sessionStorage.clear();vi.mocked(saveComplaintDraft).mockReset().mockResolvedValue({id:'sample-draft'});
    sessionStorage.setItem('current_description','A SAMPLE defect observed');
    sessionStorage.setItem('current_evidence',JSON.stringify({image:'data:image/jpeg;base64,/9j/AA==',gpsLat:13.02,gpsLng:77.55,locationSource:'map_pin'}));
    vi.spyOn(api,'getCategories').mockResolvedValue({data:{categories:[{category_id:'cat-pothole',code:'pothole_road_damage',name_en:'Road damage'}]}});
    vi.spyOn(api,'resolveAuthority').mockResolvedValue({data:manual});
  });
  it('saves observable answers with a draft, re-resolves on changes, and allows assisted options without asserting ownership',async()=>{
    render(<BrowserRouter><ReviewView initialAnalysis={{category:'pothole_road_damage',source:'fallback'}} /></BrowserRouter>);
    const question=await screen.findByTestId('routing-question-premises');
    fireEvent.change(question,{target:{value:'public_road'}});
    await waitFor(()=>expect(api.resolveAuthority).toHaveBeenLastCalledWith(13.02,77.55,'pothole_road_damage',[{questionId:'premises',value:'public_road'}]));
    await waitFor(()=>expect(screen.getByTestId('prepare-package-button')).not.toBeDisabled());
    await waitFor(()=>expect(screen.getByTestId('save-draft-button')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('save-draft-button'));
    await waitFor(()=>expect(saveComplaintDraft).toHaveBeenCalledWith(expect.objectContaining({routingAnswers:[{questionId:'premises',value:'public_road'}]}),expect.any(Object)));
  });
  it('invalidates answers when coordinates change',async()=>{
    const view=render(<BrowserRouter><ReviewView initialAnalysis={{category:'pothole_road_damage',source:'fallback'}} initialEvidence={{locationLat:13.02,locationLng:77.55,locationSource:'map_pin'}} /></BrowserRouter>);
    fireEvent.change(await screen.findByTestId('routing-question-premises'),{target:{value:'public_road'}});
    view.rerender(<BrowserRouter><ReviewView initialAnalysis={{category:'pothole_road_damage',source:'fallback'}} initialEvidence={{locationLat:13.03,locationLng:77.56,locationSource:'map_pin'}} /></BrowserRouter>);
    await waitFor(()=>expect(api.resolveAuthority).toHaveBeenLastCalledWith(13.03,77.56,'pothole_road_damage',[]));
    expect(screen.getByTestId('routing-question-premises')).toHaveValue('');
  });
  it('labels an official intake separately from responsible authority and never says filed',async()=>{
    vi.mocked(api.resolveAuthority).mockResolvedValue({data:{...manual,resolution_type:'OFFICIAL_INTAKE_CHANNEL',resolved:true,questions:[],authority:{name:'SAMPLE official intake'}}});
    render(<BrowserRouter><ReviewView initialAnalysis={{category:'pothole_road_damage',source:'fallback'}} /></BrowserRouter>);
    expect(await screen.findByText('Official channel for filing')).toBeInTheDocument();
    expect(screen.queryByText('Responsible authority')).not.toBeInTheDocument();
    expect(screen.queryByText(/Filed with/)).not.toBeInTheDocument();
  });
  it('does not restore answers from an older photo at the same coordinates',async()=>{
    const photo=JSON.parse(sessionStorage.getItem('current_evidence')!);photo.timestamp='new-photo';sessionStorage.setItem('current_evidence',JSON.stringify(photo));
    sessionStorage.setItem('current_routing_answers',JSON.stringify({context:JSON.stringify(['pothole_road_damage',13.02,77.55,'old-photo']),answers:[{questionId:'premises',value:'public_road'}]}));
    render(<BrowserRouter><ReviewView initialAnalysis={{category:'pothole_road_damage',source:'fallback'}} /></BrowserRouter>);
    expect(await screen.findByTestId('routing-question-premises')).toHaveValue('');
  });
  it('labels source dates separately and never calls them a completed review',async()=>{
    vi.mocked(api.resolveAuthority).mockResolvedValue({data:{...manual,evidence:[{record_type:'coverage',record_id:'SAMPLE-ward',source_date:'2020-01-01'}]}});
    render(<BrowserRouter><ReviewView initialAnalysis={{category:'pothole_road_damage',source:'fallback'}} /></BrowserRouter>);
    expect(await screen.findByText(/Reviewed: Not reviewed/)).toHaveTextContent('SAMPLE-ward');
    expect(screen.getByText(/Source date: 2020-01-01/)).toBeInTheDocument();
  });
});
