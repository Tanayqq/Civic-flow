export interface HandoffPackage {
  complaintId: string;
  civicflowId: string;
  category: string;
  description: string;
  locationAddress?: string;
  authorityName: string;
  channelName: string;
  channelEndpoint: string;
  channelUrl?: string | null;
  channelVerified?: boolean;
  phoneChannel?: {
    endpoint_ref: string;
    verification_status: string;
  } | null;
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

    const isVerified = channel?.verification_status === 'VERIFIED';
    const hasUrl = typeof channel?.endpoint_ref === 'string' && /^https?:\/\//i.test(channel.endpoint_ref);
    const verifiedUrl = isVerified && hasUrl ? channel.endpoint_ref : null;

    let step2 = '2. Open the Namma Bengaluru (Sahaaya 2.0) app';
    if (verifiedUrl) {
      step2 = `2. Open the official channel: ${verifiedUrl}`;
    } else if (channel?.method === 'phone' && channel?.endpoint_ref?.startsWith('tel:')) {
      step2 = `2. Call the official helpline: ${channel.endpoint_ref}`;
    }

    return {
      complaintId: complaint.id,
      civicflowId: complaint.civicflow_id,
      category: complaint.category?.name_en || complaint.category_id,
      description: complaint.description,
      locationAddress: complaint.location_address,
      authorityName: channel?.authority?.name || 'Responsible Civic Authority',
      channelName: channel?.method === 'phone' ? 'Helpline' : 'Namma Bengaluru (Sahaaya 2.0) app',
      channelEndpoint: verifiedUrl || (channel?.method === 'phone' ? channel.endpoint_ref : ''),
      channelUrl: verifiedUrl,
      channelVerified: isVerified,
      instructions: [
        '1. Copy the formatted summary text below.',
        step2,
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
