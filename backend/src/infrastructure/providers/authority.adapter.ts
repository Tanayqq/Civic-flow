export interface HandoffPackage {
  complaintId: string;
  civicflowId: string;
  category: string;
  description: string;
  locationAddress?: string;
  authorityName: string;
  channelName: string;
  channelEndpoint: string;
  instructions: string[];
  preparedTextToCopy: string;
}

export interface AuthorityAdapter {
  readonly id: string;
  readonly name: string;
  prepareHandoff(complaint: any, channel: any): Promise<HandoffPackage>;
}

export class ManualHandoffAdapter implements AuthorityAdapter {
  readonly id = 'manual_handoff';
  readonly name = 'Citizen Assisted Filing Adapter';

  async prepareHandoff(complaint: any, channel: any): Promise<HandoffPackage> {
    const summary = `Civic Issue Report [${complaint.civicflow_id}]
Category: ${complaint.category?.name_en || complaint.category_id}
Description: ${complaint.description}
Location: ${complaint.location_address || `Lat ${complaint.location_lat}, Lng ${complaint.location_lng}`}
Ward: ${complaint.ward?.name || 'Selected by citizen'}
Reported via: CivicFlow (Bengaluru Pilot)`;

    return {
      complaintId: complaint.id,
      civicflowId: complaint.civicflow_id,
      category: complaint.category?.name_en || complaint.category_id,
      description: complaint.description,
      locationAddress: complaint.location_address,
      authorityName: channel.authority?.name || 'Responsible Civic Authority',
      channelName: channel.method === 'phone' ? 'Helpline' : 'Official Portal / App (Sahaaya 2.0)',
      channelEndpoint: channel.endpoint_ref,
      instructions: [
        '1. Copy the formatted summary text below.',
        `2. Open the official channel: ${channel.endpoint_ref}`,
        '3. Paste the summary and submit your complaint.',
        '4. Note your official Grievance/Reference ID and confirm here.'
      ],
      preparedTextToCopy: summary,
    };
  }
}

export class MockAdapter implements AuthorityAdapter {
  readonly id = 'mock';
  readonly name = 'Mock Testing Adapter';

  async prepareHandoff(complaint: any, channel: any): Promise<HandoffPackage> {
    return {
      complaintId: complaint.id,
      civicflowId: complaint.civicflow_id,
      category: 'Mock Category',
      description: complaint.description,
      authorityName: 'Mock Authority',
      channelName: 'Mock Channel',
      channelEndpoint: 'mock://test',
      instructions: ['Step 1: Test', 'Step 2: Done'],
      preparedTextToCopy: 'Mock Summary',
    };
  }
}
