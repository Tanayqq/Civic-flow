import React from 'react';
import { describe,it,expect,vi,afterEach } from 'vitest';
import { render,screen,cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { ReportsListView } from '../features/reports/ReportsListView';
import { api } from '../services/api';

afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('opted-in in-app follow-up reminders',()=>{
  it('shows only due opted-in reminders without inventing an official status',async()=>{
    const base={status:'READY_TO_FILE',description:'SAMPLE defect',category:{name_en:'SAMPLE issue'}};
    vi.spyOn(api,'listComplaints').mockResolvedValue({success:true,data:{complaints:[
      {...base,id:'due',civicflow_id:'SAMPLE-DUE',followup_reminder_opt_in:true,followup_due_at:'2000-01-01T00:00:00Z'},
      {...base,id:'future',civicflow_id:'SAMPLE-FUTURE',followup_reminder_opt_in:true,followup_due_at:'2999-01-01T00:00:00Z'},
      {...base,id:'optout',civicflow_id:'SAMPLE-OPTOUT',followup_reminder_opt_in:false,followup_due_at:'2000-01-01T00:00:00Z'},
      {...base,id:'invalid',civicflow_id:'SAMPLE-INVALID',followup_reminder_opt_in:true,followup_due_at:'invalid'},
    ]}});
    render(<MemoryRouter><ReportsListView/></MemoryRouter>);
    expect(await screen.findByTestId('followup-reminder')).toHaveTextContent('not an official status update');
    expect(screen.getAllByTestId('followup-reminder')).toHaveLength(1);
  });
});
