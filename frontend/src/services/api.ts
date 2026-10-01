export const API_BASE = '/api';

export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const defaultHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest', // Anti-CSRF protection header
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: 'include', // Sends httpOnly auth cookie
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || 'API request failed');
  }
  return data;
}

export const api = {
  // Auth
  register: (payload: any) => apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: any) => apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  getMe: () => apiRequest('/me'),
  deleteMyData: () => apiRequest('/me/data', { method: 'DELETE' }),

  // Categories
  getCategories: () => apiRequest('/categories'),

  // Authorities
  resolveAuthority: (lat: number, lng: number, issueType: string) =>
    apiRequest(`/authorities/resolve?lat=${lat}&lng=${lng}&issueType=${issueType}`),

  // Complaints
  createComplaint: (payload: any, idempotencyKey?: string) =>
    apiRequest('/complaints', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify(payload),
    }),
  listComplaints: () => apiRequest('/complaints'),
  getComplaint: (id: string) => apiRequest(`/complaints/${id}`),
  prepareHandoff: (id: string) => apiRequest(`/complaints/${id}/prepare`, { method: 'POST' }),
  markFiled: (id: string) => apiRequest(`/complaints/${id}/mark-filed`, { method: 'POST' }),
  addReference: (id: string, reference: string) =>
    apiRequest(`/complaints/${id}/reference`, { method: 'POST', body: JSON.stringify({ reference }) }),
};
