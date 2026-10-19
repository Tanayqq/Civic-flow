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
Ward: ${complaint.ward?.name || 'Unknown (needs manual check)'}
Reported via: CivicFlow (Bengaluru Pilot)`;

    const isVerified = channel?.verification_status === 'VERIFIED';
    let verifiedUrl: string | null = null;
    try {
      const endpoint = new URL(channel?.endpoint_ref);
      if (isVerified && endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password) verifiedUrl = endpoint.href;
    } catch { /* Invalid endpoints never become official handoff links. */ }
    if (!verifiedUrl || !channel?.authority?.name) {
      throw new Error('Verified authority and HTTPS filing channel are required');
    }
    const step2 = `2. Open the official channel: ${verifiedUrl}`;

    return {
      complaintId: complaint.id,
      civicflowId: complaint.civicflow_id,
      category: complaint.category?.name_en || complaint.category_id,
      description: complaint.description,
      locationAddress: complaint.location_address,
      authorityName: channel.authority.name,
      channelName: 'Official filing channel',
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
