// Same-origin on purpose: Vercel (vercel.json) and the Vite dev server proxy /api and /health to the backend,
// so the login cookie is first-party. A cross-site API URL breaks sign-in where third-party cookies are blocked (e.g. Safari).
export const SERVER_BASE = '';
export const API_BASE = `${SERVER_BASE}/api`;

// Render often refuses (429) to wake a sleeping server when Vercel's shared addresses ask, but wakes it for a visitor's own.
// Used only for the wake-up check, and only on the live site: no login cookie is involved. Same host as in vercel.json.
const LIVE_SITE = 'civic-flow-wheat.vercel.app';
const LIVE_BACKEND = 'https://civic-flow-1xrx.onrender.com';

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

  // Rate limiters and the hosting proxy can answer with plain text; keep the status for callers.
  const data = await response.json().catch((error) => {
    if (response.ok) throw error;
    return {};
  });
  if (!response.ok) {
    const error: any = new Error(data.error?.message || 'API request failed');
    error.code = data.error?.code;
    error.status = response.status;
    error.routingResult = data.data;
    throw error;
  }
  return data;
}

// Issue categories are public and the same for everyone, so screens share one answer for a few minutes.
// Nothing account-specific may be kept like this.
let sharedCategories: { at: number; request: Promise<any> } | undefined;

export const api = {
  // Server Health / Warm-up check
  // Render's free tier holds a request while it wakes (up to a minute), or answers 429 straight away.
  // So let each request wait, and space the retries out instead of sending a burst.
  checkHealth: async (maxWaitMs = 180_000): Promise<boolean> => {
    const deadline = Date.now() + maxWaitMs;
    for (let attempt = 1; Date.now() < deadline; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), Math.min(60_000, deadline - Date.now()));
      // Every second try goes through Vercel, in case the visitor's network blocks Render.
      const base = attempt % 2 === 1 && window.location.hostname === LIVE_SITE ? LIVE_BACKEND : SERVER_BASE;
      try {
        const res = await fetch(`${base}/health`, { signal: controller.signal });
        if (res.ok) return true;
      } catch {
        // Server spinning up
      } finally {
        clearTimeout(timeoutId);
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(15_000, attempt * 5_000, deadline - Date.now())));
    }
    return false;
  },

  // Auth
  register: (payload: any) => apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: any) => apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  startGuest: () => apiRequest('/auth/guest', { method: 'POST', body: JSON.stringify({ consentGiven: true }) }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  getMe: () => apiRequest('/me'),
  deleteMyData: () => apiRequest('/me/data', { method: 'DELETE' }),

  // Categories
  getCategories: (): Promise<any> => {
    if (!sharedCategories || Date.now() - sharedCategories.at > 5 * 60_000) {
      const entry = { at: Date.now(), request: apiRequest('/categories') };
      sharedCategories = entry;
      entry.request.catch(() => { if (sharedCategories === entry) sharedCategories = undefined; }); // a failure is retried by the next caller
    }
    return sharedCategories.request;
  },

  // Authorities
  resolveAuthority: (lat: number, lng: number, issueType: string, answers: {questionId:string;value:string}[] = [], station?:{stationCode:string;confirmed:true}) =>
    apiRequest(`/authorities/resolve?lat=${lat}&lng=${lng}&issueType=${encodeURIComponent(issueType)}&answers=${encodeURIComponent(JSON.stringify(answers))}${station?`&stationCode=${encodeURIComponent(station.stationCode)}&stationConfirmed=true`:''}`),
  searchStations:(query:string,signal?:AbortSignal)=>apiRequest<{success:boolean;data:{stations:{station_code:string;name:string}[]}}>(`/authorities/stations?q=${encodeURIComponent(query)}`,{signal}),

  // Complaints & AI Intake
  analyzeComplaint: (payload: { text: string; location?: string; hasPhoto?: boolean; photoBase64?: string }) =>
    apiRequest('/complaints/analyze', { method: 'POST', body: JSON.stringify(payload) }),
  draftComplaint: (payload: { category: string; text: string; location?: string; severity?: string }) =>
    apiRequest('/complaints/draft', { method: 'POST', body: JSON.stringify(payload) }),
  createComplaint: (payload: any, idempotencyKey?: string) =>
    apiRequest('/complaints', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify(payload),
    }),
  listComplaints: () => apiRequest('/complaints'),
  getComplaint: (id: string) => apiRequest(`/complaints/${id}`),
  prepareHandoff: (id: string) => apiRequest(`/complaints/${id}/prepare`, { method: 'POST' }),
  getHandoff: (id: string, channelId?: string, lang = 'en', signal?: AbortSignal, directoryRegion?: string, purpose?:'follow_up', includeSupport?:boolean) =>
    apiRequest(`/complaints/${encodeURIComponent(id)}/handoff?lang=${encodeURIComponent(lang)}${channelId ? `&channelId=${encodeURIComponent(channelId)}` : ''}${directoryRegion ? `&directoryRegion=${encodeURIComponent(directoryRegion)}` : ''}${purpose?`&purpose=follow_up&includeSupport=${includeSupport===true}`:''}`, { signal }),
  recordHandoffOpened: (id: string, payload: { channelId: string; lang: string; consent: true; reminderOptIn: boolean; directoryRegion?: string; purpose?:string; includeSupport?:string }, key: string) =>
    apiRequest(`/complaints/${encodeURIComponent(id)}/handoff-opened`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(payload) }),
  reportHandoffLink: (id: string, channelId: string, key: string) =>
    apiRequest(`/complaints/${encodeURIComponent(id)}/handoff-link-problem`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ channelId }) }),
  markFiled: (id: string) => apiRequest(`/complaints/${id}/mark-filed`, { method: 'POST' }),
  addReference: (id: string, reference: string) =>
    apiRequest(`/complaints/${id}/reference`, { method: 'POST', body: JSON.stringify({ reference }) }),
  searchPlaces: (query: string, lang = 'en', signal?: AbortSignal) =>
    apiRequest<{ success: boolean; data: { label: string; lat: number; lng: number }[] }>(`/location/search?q=${encodeURIComponent(query)}&lang=${encodeURIComponent(lang)}`, { signal }),
  reverseGeocode: (lat: number, lng: number, lang: string = 'en') =>
    apiRequest(`/location/reverse-geocode?lat=${lat}&lng=${lng}&lang=${lang}`),
  nearbyLandmarks: (lat: number, lng: number, lang = 'en') =>
    apiRequest<{ success: boolean; data: { landmarks: { name: string; distanceMeters: number }[]; attribution: string } }>(`/location/nearby-landmarks?lat=${lat}&lng=${lng}&lang=${encodeURIComponent(lang)}`),
};
