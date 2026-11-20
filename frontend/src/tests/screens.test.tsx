import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../i18n';
import { HomeView } from '../features/home/HomeView';
import { CaptureView } from '../features/capture/CaptureView';
import { ReviewView } from '../features/review/ReviewView';
import { HandoffView } from '../features/handoff/HandoffView';
import { ComplaintDetailView } from '../features/complaints/ComplaintDetailView';
import { LanguageSwitch } from '../components/ui/LanguageSwitch';
import { Navbar } from '../components/ui/Navbar';
import { RegisterView } from '../features/auth/RegisterView';
import { MapPinPicker } from '../features/capture/MapPinPicker';
import * as imageProcessor from '../services/image-processor';
import { api } from '../services/api';
// Screen tests isolate draft persistence; its real upload/idempotency contract has dedicated tests.
vi.mock('../services/save-complaint-draft', () => ({
  saveComplaintDraft: async (payload: Record<string, unknown>) => {
    const result = await api.createComplaint(payload);
    return result.data.complaint;
  },
}));


describe('Frontend Screen Skeletons & Bilingual UI (Phase 1)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    i18n.changeLanguage('en');
  });

  it('renders HomeView with Bengaluru pilot banner, categories, and readable inverted Report Issue button', () => {
    render(
      <BrowserRouter>
        <HomeView />
      </BrowserRouter>
    );

    expect(screen.getByText(/Bengaluru Civic Redressal/i)).toBeInTheDocument();
    expect(screen.getByText(/How CivicFlow Works/i)).toBeInTheDocument();

    const reportBtn = screen.getByTestId('home-report-issue-button');
    expect(reportBtn).toBeInTheDocument();
    expect(reportBtn.className).toContain('bg-white');
    expect(reportBtn.className).toContain('text-[#0078D4]');
    expect(reportBtn.className).not.toMatch(/\bbg-\[#0078D4\] text-white\b/);
  });

  it('renders CaptureView with "Captured in-app" wording (Non-negotiable rule)', () => {
    render(
      <BrowserRouter>
        <CaptureView />
      </BrowserRouter>
    );

    expect(screen.getByText(/Captured in-app/i)).toBeInTheDocument();
    expect(screen.getByText(/Issue location/i)).toBeInTheDocument();
  });

  it('renders ReviewView with AI suggestion card and citizen confirmation', () => {
    render(
      <BrowserRouter>
        <ReviewView initialAnalysis={{ category: 'cat-pothole', source: 'model', confidence: 0.92 }} />
      </BrowserRouter>
    );

    expect(screen.getByText(/AI Classification Suggestion/i)).toBeInTheDocument();
    expect(screen.getByText(/Why this Authority/i)).toBeInTheDocument();
  });

  it('renders HandoffView with assisted filing steps and no fake submitted state', () => {
    render(
      <BrowserRouter>
        <HandoffView />
      </BrowserRouter>
    );

    expect(screen.getByText(/No verified filing package is available/i)).toBeInTheDocument();
    expect(screen.getByText(/I've filed it/i)).toBeInTheDocument();
    expect(screen.getByText(/Never mark filed unless you have submitted/i)).toBeInTheDocument();
    // No link rendered for unverified/no-url default
    expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();
  });

  it('renders HandoffView without link button when channel URL is missing or unverified (plain-text instructions only)', () => {
    render(
      <BrowserRouter>
        <HandoffView
          handoffPackage={{
            channelUrl: null,
            channelEndpoint: '',
            channelVerified: false,
          }}
        />
      </BrowserRouter>
    );

    // No link button rendered
    expect(screen.queryByTestId('handoff-channel-link')).not.toBeInTheDocument();
    // Plain-text instructions rendered
    expect(screen.getByText(/No verified filing link is available/i)).toBeInTheDocument();
    expect(screen.queryByText(/Open the selected official channel/i)).not.toBeInTheDocument();
  });

  it('renders HandoffView with link button only when verified URL exists', () => {
    render(
      <BrowserRouter>
        <HandoffView
          handoffPackage={{
            channelUrl: 'https://verified-portal.example.gov.in',
            channelEndpoint: 'https://verified-portal.example.gov.in',
            channelVerified: true,
            canOpen: true,
            identityStatus: 'VERIFIED',
          }}
        />
      </BrowserRouter>
    );

    const link = screen.getByTestId('handoff-channel-link');
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', 'https://verified-portal.example.gov.in');
  });

  it('renders HandoffView with no hard-coded phone number by default when no channel is given', () => {
    render(
      <BrowserRouter>
        <HandoffView phoneChannel={null} />
      </BrowserRouter>
    );

    // Call button hides when there is no channel
    expect(screen.queryByTestId('handoff-call-button')).not.toBeInTheDocument();
    expect(screen.queryByText(/1533/)).not.toBeInTheDocument();
  });

  it('hides the call button when phone channel is UNVERIFIED in production', () => {
    render(
      <BrowserRouter>
        <HandoffView
          isProduction={true}
          phoneChannel={{
            endpoint_ref: 'tel:1533',
            verification_status: 'UNVERIFIED',
          }}
        />
      </BrowserRouter>
    );

    expect(screen.queryByTestId('handoff-call-button')).not.toBeInTheDocument();
  });

  it('renders the call button when phone channel is VERIFIED in production with templated text', () => {
    render(
      <BrowserRouter>
        <HandoffView
          isProduction={true}
          phoneChannel={{
            endpoint_ref: 'tel:1916',
            verification_status: 'VERIFIED',
            identityStatus: 'VERIFIED',
            canOpen: true,
          }}
        />
      </BrowserRouter>
    );

    const callBtn = screen.getByTestId('handoff-call-button');
    expect(callBtn).toBeInTheDocument();
    expect(callBtn).toHaveAttribute('href', 'tel:1916');
    expect(screen.getByText(/Call 1916/i)).toBeInTheDocument();
  });

  it('keeps unverified development phone records inert', () => {
    render(
      <BrowserRouter>
        <HandoffView
          isProduction={false}
          phoneChannel={{
            endpoint_ref: 'tel:1533',
            verification_status: 'UNVERIFIED',
          }}
        />
      </BrowserRouter>
    );

    expect(screen.queryByTestId('handoff-call-button')).not.toBeInTheDocument();
  });

  it('renders ComplaintDetailView with honest timeline', () => {
    const mockComplaint = {
      id: 'test-123',
      civicflow_id: 'CF-BLR-2026-104928',
      status: 'FILED_BY_CITIZEN',
      official_reference: 'SHY-2026-98124',
      description: 'Dangerous pothole on road surface requiring urgent patching.',
      location_address: '12.97160, 77.59460',
      category: { name_en: 'Potholes & Road Damage' },
      status_history: [
        {
          id: '1',
          status: 'FILED_BY_CITIZEN',
          is_verified: false,
          notes: 'Reported by citizen',
          timestamp: new Date().toISOString(),
        },
      ],
    };

    render(
      <BrowserRouter>
        <ComplaintDetailView initialComplaint={mockComplaint} />
      </BrowserRouter>
    );

    expect(screen.getByText(/Honest Status Timeline/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox',{name:'Official Grievance Reference'})).toBeInTheDocument();
  });

  it('toggles language between English and Kannada cleanly', () => {
    render(
      <BrowserRouter>
        <LanguageSwitch />
        <HomeView />
      </BrowserRouter>
    );

    const switchBtn = screen.getByTitle(/Switch Language/i);
    fireEvent.click(switchBtn);

    // After toggle, text should be in Kannada
    expect(screen.getByText(/ಬೆಂಗಳೂರು ನಾಗರಿಕ ಸಮಸ್ಯೆ ಪರಿಹಾರ/i)).toBeInTheDocument();
  });

  it('renders friendly notice when authorities are not configured', async () => {
    const { api } = await import('../services/api');
    const { waitFor } = await import('@testing-library/react');
    const { vi } = await import('vitest');

    vi.spyOn(api, 'resolveAuthority').mockRejectedValue({
      code: 'NO_AUTHORITIES_CONFIGURED',
      message: 'No verified authorities are currently configured',
    });

    render(
      <BrowserRouter>
        <ReviewView
          initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
          initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
        />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('no-authorities-configured-notice')).toBeInTheDocument();
      expect(screen.getByText(/Civic Authorities Not Configured/i)).toBeInTheDocument();
      expect(screen.getAllByText(/NEEDS MANUAL CHECK/i).length).toBeGreaterThan(0);
    });
  });

  it('displays photo analysis failed notice and category picker when analysis category is null', () => {
    render(
      <BrowserRouter>
        <ReviewView initialAnalysis={{ category: null, source: 'fallback' }} />
      </BrowserRouter>
    );

    // Shows clear notice
    expect(screen.getByTestId('photo-analysis-notice')).toBeInTheDocument();
    expect(
      screen.getByText(/AI could not analyse the photo. Please choose the issue type./i)
    ).toBeInTheDocument();

    // Category picker is present
    expect(screen.getByTestId('category-picker-section')).toBeInTheDocument();
    expect(screen.getByTestId('category-select')).toBeInTheDocument();

    // No draft is shown before category is selected
    expect(screen.queryByTestId('draft-card')).not.toBeInTheDocument();
  });

  it('labels fallback results as "automatic text-based suggestion" and displays citizen confirmation notice', () => {
    render(
      <BrowserRouter>
        <ReviewView initialAnalysis={{ category: 'cat-garbage', source: 'fallback' }} />
      </BrowserRouter>
    );

    // Labeled as automatic text-based suggestion
    const sourceLabel = screen.getByTestId('suggestion-source-label');
    expect(sourceLabel).toBeInTheDocument();
    expect(sourceLabel).toHaveTextContent(/automatic text-based suggestion/i);

    // Shows citizen confirmation notice
    const confirmNotice = screen.getByTestId('confirm-category-notice');
    expect(confirmNotice).toBeInTheDocument();
    expect(confirmNotice).toHaveTextContent(/Category must be confirmed by you before filing/i);
  });

  it('requests draft only after citizen chooses a category, never before', async () => {
    const { api } = await import('../services/api');
    const { waitFor } = await import('@testing-library/react');
    const { vi } = await import('vitest');

    vi.spyOn(api, 'getCategories').mockResolvedValue({
      success: true,
      data: {
        categories: [
          { category_id: 'cat-garbage', code: 'cat-garbage', name_en: 'Solid Waste & Garbage', name_kn: 'ಘನತ್ಯಾಜ್ಯ ಮತ್ತು ಕಸ' },
          { category_id: 'cat-pothole', code: 'cat-pothole', name_en: 'Pothole & Road Damage', name_kn: 'ರಸ್ತೆ ಗುಂಡಿ' },
        ],
      },
    } as any);

    const draftSpy = vi.spyOn(api, 'draftComplaint').mockResolvedValue({
      success: true,
      data: {
        draft: {
          summaryEn: 'A complaint is submitted regarding garbage dumping.',
          summaryKn: 'ಕಸ ವಿಲೇವಾರಿ ಕುರಿತು ದೂರು ದಾಖಲಿಸಲಾಗಿದೆ.',
          actionRequired: 'Inspect and repair the reported issue.',
          urgencyRationale: 'AI-suggested severity rating: MEDIUM based on reported civic concern.',
          source: 'model',
        },
      },
    } as any);

    render(
      <BrowserRouter>
        <ReviewView initialAnalysis={{ category: null, source: 'fallback' }} />
      </BrowserRouter>
    );

    // Initial state: no draft shown, no draft request fired
    expect(screen.queryByTestId('draft-card')).not.toBeInTheDocument();
    expect(draftSpy).not.toHaveBeenCalled();

    // Wait for categories to load in select
    await waitFor(() => {
      expect(screen.getByText(/Solid Waste & Garbage/i)).toBeInTheDocument();
    });

    // Citizen chooses category
    const select = screen.getByTestId('category-select');
    fireEvent.change(select, { target: { value: 'cat-garbage' } });

    // Draft API is called
    await waitFor(() => {
      expect(draftSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'cat-garbage',
        })
      );
      // Draft card appears
      expect(screen.getByTestId('draft-card')).toBeInTheDocument();
      expect(
        screen.getByText(/A complaint is submitted regarding garbage dumping/i)
      ).toBeInTheDocument();
    });
  });

  it('renders photo analysis failed notice in Kannada when language is switched', () => {
    i18n.changeLanguage('kn');

    render(
      <BrowserRouter>
        <ReviewView initialAnalysis={{ category: null, source: 'fallback' }} />
      </BrowserRouter>
    );

    expect(screen.getByTestId('photo-analysis-notice')).toBeInTheDocument();
    expect(
      screen.getByText(/ಫೋಟೋವನ್ನು ವಿಶ್ಲೇಷಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ/i)
    ).toBeInTheDocument();
  });

  describe('Regression: Location Accuracy, Distinguishing AI/Fallback, and No Fabricated Data (Rules 1-7)', () => {
    it('proves non-Bengaluru coordinates (e.g. Tumkur) survive entire flow without fabricating Bengaluru authority', async () => {
      const { api } = await import('../services/api');
      const { waitFor } = await import('@testing-library/react');
      const { vi } = await import('vitest');

      vi.spyOn(api, 'resolveAuthority').mockResolvedValue({
        success: true,
        data: {
          resolved: false,
          routing_confidence: 'MANUAL_CHECK',
          authority: null,
          department: null,
          local_body: null,
          ward: null,
          channels: [],
          explanation: 'Routing needs manual verification: location is outside verified coverage boundaries.',
        },
      } as any);

      const createSpy = vi.spyOn(api, 'createComplaint').mockResolvedValue({
        success: true,
        data: {
          complaint: { id: 'cmp-tumkur-123' },
        },
      } as any);

      vi.spyOn(api, 'prepareHandoff').mockResolvedValue({
        success: true,
        data: { handoffPackage: {} },
      } as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 13.3400, locationLng: 77.1000, locationSource: 'map_pin' }}
          />
        </BrowserRouter>
      );

      // Verify non-Bengaluru coordinates rendered accurately
      expect(screen.getByTestId('location-coordinates')).toHaveTextContent('13.34000° N, 77.10000° E');
      expect(screen.getByText(/Manually selected location/i)).toBeInTheDocument();

      // Verify Tumkur does not receive fabricated Bengaluru authority
      await waitFor(() => {
        expect(screen.getByTestId('routed-authority-name')).toHaveTextContent(/Unknown \(needs manual check\)/i);
        expect(screen.queryByText(/Bengaluru Central City Corporation/i)).not.toBeInTheDocument();
        expect(screen.getByTestId('routing-explanation')).toHaveTextContent(/outside verified coverage boundaries/i);
      });

      // A confirmed location permits draft saving and viewing options, without confirming ownership.
      const prepBtn = screen.getByTestId('prepare-package-button');
      expect(prepBtn).not.toBeDisabled();
      fireEvent.change(screen.getByTestId('description-input'), {target:{value:'A sample road defect'}});
      fireEvent.click(screen.getByTestId('save-draft-button'));

      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith({
          categoryId: 'cat-pothole',
          description: 'A sample road defect',
          landmark: null,
          locationLat: 13.3400,
          locationLng: 77.1000,
          locationAddress: '13.34000, 77.10000',
          localBodyId: undefined,
          wardId: undefined,
          wardSource: 'unknown',
          routingConfidence: 'MANUAL_CHECK',
          routingAnswers: [],
        });
      });
    });

    it('clears previous authority state on category/location change, disables prepare button while pending, and does not retain previous authority on lookup failure', async () => {
      const { api } = await import('../services/api');
      const { waitFor } = await import('@testing-library/react');
      const { vi } = await import('vitest');

      let resolveFirstCall: (data: any) => void = () => {};
      const firstPromise = new Promise((resolve) => {
        resolveFirstCall = resolve;
      });

      const resolveSpy = vi.spyOn(api, 'resolveAuthority')
        .mockImplementationOnce(() => firstPromise as any);

      vi.spyOn(api, 'getCategories').mockResolvedValue({
        success: true,
        data: {
          categories: [
            { category_id: 'cat-garbage', code: 'cat-garbage', name_en: 'Solid Waste & Garbage', name_kn: 'ಘನತ್ಯಾಜ್ಯ ಮತ್ತು ಕಸ' },
            { category_id: 'cat-pothole', code: 'cat-pothole', name_en: 'Pothole & Road Damage', name_kn: 'ರಸ್ತೆ ಗುಂಡಿ' },
          ],
        },
      } as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // Wait for categories to load
      await waitFor(() => {
        expect(screen.getByText(/Solid Waste & Garbage/i)).toBeInTheDocument();
      });

      // Preparation button is disabled while routing is pending
      const prepBtn = screen.getByTestId('prepare-package-button');
      expect(prepBtn).toBeDisabled();

      // Resolve initial lookup
      resolveFirstCall({
        success: true,
        data: {
          resolved: true,
          routing_confidence: 'HIGH',
          resolution_type: 'CONFIRMED_AUTHORITY',
          authority: { id: 'auth-central', name: 'Bengaluru Central Corporation' },
          department: { id: 'dept-roads', name: 'Road Infrastructure' },
          local_body: { id: 'lb-blr-central', name: 'Greater Bengaluru Central' },
          ward: { id: 'ward-blr-111', number: 111, name: 'Shantalanagar', ward_source: 'official_polygon' },
          channels: [],
          explanation: 'Resolved based on verified municipal jurisdiction boundary.',
        },
      });

      await waitFor(() => {
        expect(screen.getByTestId('routed-authority-name')).toHaveTextContent('Bengaluru Central Corporation');
        expect(prepBtn).toBeEnabled();
      });

      // Change category: immediately clears authority state and disables button while new lookup is pending
      let rejectSecondCall: (err: any) => void = () => {};
      const secondPromise = new Promise((_, reject) => {
        rejectSecondCall = reject;
      });
      resolveSpy.mockImplementationOnce(() => secondPromise as any);

      const select = screen.getByTestId('category-select');
      fireEvent.change(select, { target: { value: 'cat-garbage' } });

      // State is immediately cleared and button is disabled
      expect(prepBtn).toBeDisabled();
      expect(screen.getByTestId('routed-authority-name')).toHaveTextContent(/Unknown \(needs manual check\)/i);

      // Now lookup fails: must NOT retain or restore the previous Bengaluru Central authority
      rejectSecondCall(new Error('Network error'));

      await waitFor(() => {
        expect(screen.getByTestId('routed-authority-name')).toHaveTextContent(/Unknown \(needs manual check\)/i);
      });
    });

    it('blocks package preparation when location is unknown', () => {
      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: null, locationLng: null, locationSource: 'unknown' }}
          />
        </BrowserRouter>
      );

      expect(screen.getByTestId('location-coordinates')).toHaveTextContent(/Location Unknown/i);
      expect(screen.getByTestId('location-unconfirmed-notice')).toBeInTheDocument();
      expect(screen.getByTestId('prepare-package-button')).toBeDisabled();
    });

    it('ensures missing data never becomes placeholder data in review screen', () => {
      sessionStorage.clear();

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: null, source: 'fallback' }}
            initialEvidence={{ locationLat: null, locationLng: null, locationSource: 'unknown' }}
          />
        </BrowserRouter>
      );

      // No fake pothole text
      const textarea = screen.getByTestId('description-input');
      expect((textarea as HTMLTextAreaElement).value).toBe('');

      // No fake MG Road / Ward 111 / Shantalanagar
      expect(screen.queryByText(/Near MG Road/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Shantalanagar/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Ward 111/i)).not.toBeInTheDocument();

      // Ward source is unknown, not citizen_selected
      expect(screen.getByTestId('ward-source-label')).toHaveTextContent('Ward: not verified');
    });

    it('distinguishes AI model results, fallback results, and failed analysis without presenting fallback score as model confidence', () => {
      const { rerender } = render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model', confidence: 0.94 }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // AI model: shows confidence %
      expect(screen.getByTestId('ai-confidence-badge')).toHaveTextContent('94%');
      expect(screen.queryByTestId('suggestion-source-label')).not.toBeInTheDocument();

      // Fallback: shows fallback label, never shows confidence score
      rerender(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'fallback', confidence: 0.88 }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );
      expect(screen.getByTestId('suggestion-source-label')).toHaveTextContent(/automatic text-based suggestion/i);
      expect(screen.queryByTestId('ai-confidence-badge')).not.toBeInTheDocument();
      expect(screen.queryByText(/88%/i)).not.toBeInTheDocument();

      // Failed analysis: null category shows failure alert and no confidence score
      rerender(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: null, source: 'fallback', confidence: 0 }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );
      expect(screen.getByTestId('photo-analysis-notice')).toBeInTheDocument();
      expect(screen.queryByTestId('ai-confidence-badge')).not.toBeInTheDocument();
    });

    it('verifies unsupported "DPDP Act 2023 Compliant" claim is removed and mobile overflow protection is active', () => {
      render(
        <BrowserRouter>
          <Navbar user={null} onLogout={() => {}} />
        </BrowserRouter>
      );

      // Subtitle badge is hidden on mobile screens
      const subtitle = screen.getByText(/Bengaluru Pilot/i);
      expect(subtitle.className).toContain('hidden sm:inline-block');

      // No "DPDP Act 2023 Compliant" claim
      expect(screen.queryByText(/DPDP Act 2023 Compliant/i)).not.toBeInTheDocument();
    });
  });

  describe('Registration Validation & Security (Requirements 1-5)', () => {
    it('renders RegisterView with unverified phone notice, min 15 chars placeholder, and new-password autocomplete', () => {
      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      // Phone is labeled as optional and unverified
      expect(screen.getByText(/Phone Number \(Optional - Unverified\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Phone numbers are unverified and will not be used for login or recovery/i)).toBeInTheDocument();

      // Password input supports password managers with new-password and minLength=15
      const passwordInput = screen.getByPlaceholderText(/Minimum 15 characters/i);
      expect(passwordInput).toBeInTheDocument();
      expect(passwordInput).toHaveAttribute('type', 'password');
      expect(passwordInput).toHaveAttribute('autocomplete', 'new-password');
      expect(passwordInput).toHaveAttribute('minlength', '15');
    });

    it('rejects invalid Indian mobile number with English error message', () => {
      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      const nameInput = screen.getByPlaceholderText(/e\.g\. Ramesh Kumar/i);
      const emailInput = screen.getByPlaceholderText(/citizen@bengaluru\.in/i);
      const phoneInput = screen.getByPlaceholderText(/98765 43210/i);
      const passwordInput = screen.getByPlaceholderText(/Minimum 15 characters/i);
      const consentCheckbox = screen.getByRole('checkbox');
      const submitBtn = screen.getByRole('button', { name: /Register Account/i });

      fireEvent.change(nameInput, { target: { value: 'Ramesh Kumar' } });
      fireEvent.change(emailInput, { target: { value: 'ramesh@example.com' } });
      fireEvent.change(phoneInput, { target: { value: '1234567890' } }); // Invalid prefix
      fireEvent.change(passwordInput, { target: { value: 'ValidPassphrase2026!WithSpaces' } });
      fireEvent.click(consentCheckbox);

      expect(submitBtn).not.toBeDisabled();
      fireEvent.click(submitBtn);

      // English error
      expect(screen.getByText(/Please enter a valid Indian mobile number starting with 6-9/i)).toBeInTheDocument();
    });

    it('rejects invalid Indian mobile number with Kannada error message when Kannada is active', () => {
      i18n.changeLanguage('kn');
      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      const nameInput = screen.getByPlaceholderText(/Ramesh Kumar/i);
      const emailInput = screen.getByPlaceholderText(/citizen@bengaluru\.in/i);
      const phoneInput = screen.getByPlaceholderText(/98765 43210/i);
      const passwordInput = screen.getByPlaceholderText(/ಕನಿಷ್ಠ 15 ಅಕ್ಷರಗಳು/i);
      const consentCheckbox = screen.getByRole('checkbox');
      const submitBtn = screen.getByRole('button', { name: /ಖಾತೆಯನ್ನು ನೋಂದಾಯಿಸಿ/i });

      fireEvent.change(nameInput, { target: { value: 'ರಮೇಶ್ ಕುಮಾರ್' } });
      fireEvent.change(emailInput, { target: { value: 'ramesh@example.com' } });
      fireEvent.change(phoneInput, { target: { value: '98765' } }); // Invalid length
      fireEvent.change(passwordInput, { target: { value: 'ValidPassphrase2026!WithSpaces' } });
      fireEvent.click(consentCheckbox);

      expect(submitBtn).not.toBeDisabled();
      fireEvent.click(submitBtn);

      expect(screen.getByText(/ದಯವಿಟ್ಟು 6-9 ರಿಂದ ಪ್ರಾರಂಭವಾಗುವ ಮಾನ್ಯವಾದ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ/i)).toBeInTheDocument();
      i18n.changeLanguage('en');
    });

    it('rejects passwords shorter than 15 characters or from the common blocklist', () => {
      i18n.changeLanguage('en');
      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      const nameInput = screen.getByPlaceholderText(/e\.g\. Ramesh Kumar/i);
      const emailInput = screen.getByPlaceholderText(/citizen@bengaluru\.in/i);
      const phoneInput = screen.getByPlaceholderText(/98765 43210/i);
      const passwordInput = screen.getByPlaceholderText(/Minimum 15 characters/i);
      const consentCheckbox = screen.getByRole('checkbox');
      const submitBtn = screen.getByRole('button', { name: /Register Account/i });

      fireEvent.change(nameInput, { target: { value: 'Ramesh Kumar' } });
      fireEvent.change(emailInput, { target: { value: 'ramesh@example.com' } });
      fireEvent.change(phoneInput, { target: { value: '+91 98765 43210' } });
      fireEvent.change(passwordInput, { target: { value: 'ShortPass1234!' } }); // 14 chars
      fireEvent.click(consentCheckbox);

      expect(submitBtn).not.toBeDisabled();
      fireEvent.click(submitBtn);

      expect(screen.getByText(/Password must be at least 15 characters long/i)).toBeInTheDocument();

      // Blocklisted common password
      fireEvent.change(passwordInput, { target: { value: 'passwordpassword' } }); // 16 chars, but in blocklist
      fireEvent.click(submitBtn);

      expect(screen.getByText(/This password is too common or easily guessable/i)).toBeInTheDocument();
    });

    it('allows valid Indian phone normalization and passphrases with spaces upon submission', async () => {
      i18n.changeLanguage('en');
      const mockRegister = vi.spyOn(api, 'register').mockResolvedValueOnce({
        success: true,
        data: {
          user: {
            id: 'usr-123',
            name: 'Ramesh Kumar',
            email: 'ramesh@example.com',
            phone: '+919876543210',
            phone_verified: false,
          },
        },
      } as any);

      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      const nameInput = screen.getByPlaceholderText(/e\.g\. Ramesh Kumar/i);
      const emailInput = screen.getByPlaceholderText(/citizen@bengaluru\.in/i);
      const phoneInput = screen.getByPlaceholderText(/98765 43210/i);
      const passwordInput = screen.getByPlaceholderText(/Minimum 15 characters/i);
      const consentCheckbox = screen.getByRole('checkbox');
      const submitBtn = screen.getByRole('button', { name: /Register Account/i });

      fireEvent.change(nameInput, { target: { value: 'Ramesh Kumar' } });
      fireEvent.change(emailInput, { target: { value: 'ramesh@example.com' } });
      fireEvent.change(phoneInput, { target: { value: '+91 98765 43210' } });
      // Passphrase with spaces (NIST SP 800-63B)
      fireEvent.change(passwordInput, { target: { value: 'bengaluru metro purple line' } });
      fireEvent.click(consentCheckbox);

      fireEvent.click(submitBtn);

      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Ramesh Kumar',
          email: 'ramesh@example.com',
          phone: '+919876543210', // Normalized
          password: 'bengaluru metro purple line', // Spaces preserved
          consentGiven: true,
        })
      );
    });

    it('rejects passwords with fewer than 15 supplementary Unicode characters despite string.length >= 15', () => {
      i18n.changeLanguage('en');
      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      const nameInput = screen.getByPlaceholderText(/e\.g\. Ramesh Kumar/i);
      const emailInput = screen.getByPlaceholderText(/citizen@bengaluru\.in/i);
      const passwordInput = screen.getByPlaceholderText(/Minimum 15 characters/i);
      const consentCheckbox = screen.getByRole('checkbox');
      const submitBtn = screen.getByRole('button', { name: /Register Account/i });

      fireEvent.change(nameInput, { target: { value: 'Ramesh Kumar' } });
      fireEvent.change(emailInput, { target: { value: 'ramesh@example.com' } });
      // 10 emojis: UTF-16 length is 20, but Unicode code point count is 10 (< 15)
      fireEvent.change(passwordInput, { target: { value: '😀'.repeat(10) } });
      fireEvent.click(consentCheckbox);

      fireEvent.click(submitBtn);
      expect(screen.getByText(/Password must be at least 15 characters long/i)).toBeInTheDocument();
    });

    it('allows valid multibyte passwords meeting both Unicode code point count and 72-byte limit', async () => {
      i18n.changeLanguage('en');
      const mockRegister = vi.spyOn(api, 'register').mockResolvedValueOnce({
        success: true,
        data: {
          user: {
            id: 'usr-124',
            name: 'Ramesh Kumar',
            email: 'ramesh@example.com',
            phone: null,
            phone_verified: false,
          },
        },
      } as any);

      render(
        <BrowserRouter>
          <RegisterView onRegisterSuccess={() => {}} />
        </BrowserRouter>
      );

      const nameInput = screen.getByPlaceholderText(/e\.g\. Ramesh Kumar/i);
      const emailInput = screen.getByPlaceholderText(/citizen@bengaluru\.in/i);
      const passwordInput = screen.getByPlaceholderText(/Minimum 15 characters/i);
      const consentCheckbox = screen.getByRole('checkbox');
      const submitBtn = screen.getByRole('button', { name: /Register Account/i });

      fireEvent.change(nameInput, { target: { value: 'Ramesh Kumar' } });
      fireEvent.change(emailInput, { target: { value: 'ramesh@example.com' } });
      // 15 Kannada characters: 15 Unicode code points, 45 bytes (<= 72 bytes)
      fireEvent.change(passwordInput, { target: { value: 'ಕನ್ನಡಭಾಷೆ೧೨೩೪೫೬೭' } });
      fireEvent.click(consentCheckbox);

      fireEvent.click(submitBtn);
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          password: 'ಕನ್ನಡಭಾಷೆ೧೨೩೪೫೬೭',
        })
      );
    });
  });

  // =========================================================================
  // Reverse Geocoding & Suggested Address (Requirements 4-6, 8)
  // =========================================================================
  describe('Reverse Geocoding & Address Suggestions (Requirements 4-6, 8)', () => {
    it('does not perform automatic external lookup on page load; displays plain-language disclosure', () => {
      const geocodeSpy = vi.spyOn(api, 'reverseGeocode');

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // No automatic external call on load
      expect(geocodeSpy).not.toHaveBeenCalled();

      // Explains that coordinates will be sent to Geoapify to suggest an address
      const disclosure = screen.getByTestId('geocoding-disclosure');
      expect(disclosure).toBeInTheDocument();
      expect(disclosure).toHaveTextContent(/Coordinates will be sent to Geoapify/i);

      // Suggest address action is present
      expect(screen.getByTestId('suggest-address-button')).toBeInTheDocument();
    });

    it('requests suggested address on citizen action, populates editable input, and renders linked attribution', async () => {
      const geocodeSpy = vi.spyOn(api, 'reverseGeocode').mockResolvedValueOnce({
        success: true,
        data: {
          formattedAddress: 'MG Road, Shantala Nagar, Bengaluru, Karnataka 560001, India',
          suburb: 'Shantala Nagar',
          city: 'Bengaluru',
          postcode: '560001',
          attribution: 'Powered by Geoapify | © OpenStreetMap contributors',
        },
      } as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      const suggestBtn = screen.getByTestId('suggest-address-button');
      fireEvent.click(suggestBtn);

      expect(geocodeSpy).toHaveBeenCalledWith(12.9716, 77.5946, 'en');

      await waitFor(() => {
        const addressInput = screen.getByTestId('citizen-address-input') as HTMLTextAreaElement;
        expect(addressInput.value).toBe('MG Road, Shantala Nagar, Bengaluru, Karnataka 560001, India');

        // Attribution links
        const attribution = screen.getByTestId('geocoding-attribution');
        expect(attribution).toBeInTheDocument();

        const geoapifyLink = screen.getByRole('link', { name: /Geoapify/i });
        expect(geoapifyLink).toHaveAttribute('href', 'https://www.geoapify.com/');
        expect(geoapifyLink).toHaveAttribute('target', '_blank');

        const osmLink = screen.getByRole('link', { name: /© OpenStreetMap contributors/i });
        expect(osmLink).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
        expect(osmLink).toHaveAttribute('target', '_blank');
      });
    });

    it('does not overwrite citizen edits when a late geocoding response resolves', async () => {
      let resolveGeocode: (val: any) => void = () => {};
      const delayedPromise = new Promise((resolve) => {
        resolveGeocode = resolve;
      });

      vi.spyOn(api, 'reverseGeocode').mockImplementationOnce(() => delayedPromise as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // 1. Citizen clicks suggest address
      const suggestBtn = screen.getByTestId('suggest-address-button');
      fireEvent.click(suggestBtn);

      // 2. Before response arrives, citizen types their own landmark / address
      const addressInput = screen.getByTestId('citizen-address-input') as HTMLTextAreaElement;
      fireEvent.change(addressInput, { target: { value: 'Near Metro Pillar 180, 2nd Cross, MG Road' } });
      expect(addressInput.value).toBe('Near Metro Pillar 180, 2nd Cross, MG Road');

      // 3. Late geocode resolves
      resolveGeocode({
        success: true,
        data: {
          formattedAddress: 'Late Geoapify Suggested Address',
        },
      });

      // 4. Verify citizen edit is preserved and NOT overwritten
      await waitFor(() => {
        expect(addressInput.value).toBe('Near Metro Pillar 180, 2nd Cross, MG Road');
      });
    });

    it('discards outdated geocode requests when coordinates change before completion', async () => {
      let resolveFirstCall: (val: any) => void = () => {};
      const firstPromise = new Promise((resolve) => {
        resolveFirstCall = resolve;
      });

      vi.spyOn(api, 'reverseGeocode').mockImplementationOnce(() => firstPromise as any);

      const { rerender } = render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // Trigger first geocode request
      fireEvent.click(screen.getByTestId('suggest-address-button'));

      // Coordinates change to Tumkur
      rerender(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 13.3409, locationLng: 77.101, locationSource: 'map_pin' }}
          />
        </BrowserRouter>
      );

      // First call finally resolves
      resolveFirstCall({
        success: true,
        data: {
          formattedAddress: 'MG Road, Old Bengaluru Address',
        },
      });

      // Must NOT display the old MG Road address for the new coordinates
      const addressInput = screen.getByTestId('citizen-address-input') as HTMLTextAreaElement;
      expect(addressInput.value).not.toBe('MG Road, Old Bengaluru Address');
      expect(addressInput.value).toBe('');
    });

    it('prevents pending address suggestion from overwriting citizen edits made after request started', async () => {
      let resolveDeferred: any;
      const deferredPromise = new Promise((resolve) => {
        resolveDeferred = resolve;
      });

      vi.spyOn(api, 'reverseGeocode').mockReturnValue(deferredPromise as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // Start suggestion lookup
      fireEvent.click(screen.getByTestId('suggest-address-button'));

      // While request is in flight, citizen types their own landmark/address
      const addressInput = screen.getByTestId('citizen-address-input') as HTMLTextAreaElement;
      fireEvent.change(addressInput, { target: { value: 'Near Metro Pillar 150 (Citizen Manual Edit)' } });
      expect(addressInput.value).toBe('Near Metro Pillar 150 (Citizen Manual Edit)');

      // Deferred upstream geocode response resolves afterwards
      await act(async () => {
        resolveDeferred({
          success: true,
          data: {
            formattedAddress: 'Late Upstream Geoapify Address, Bengaluru',
          },
        });
      });

      // Citizen manual edit MUST NOT be overwritten by the late suggestion
      expect(addressInput.value).toBe('Near Metro Pillar 150 (Citizen Manual Edit)');
    });

    it('invalidates pending address suggestion when language changes during lookup', async () => {
      let resolveEnglishCall: any;
      const deferredPromise = new Promise((resolve) => {
        resolveEnglishCall = resolve;
      });

      vi.spyOn(api, 'reverseGeocode').mockReturnValue(deferredPromise as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      // Trigger suggestion in English
      fireEvent.click(screen.getByTestId('suggest-address-button'));

      // While in-flight, language is switched to Kannada
      await act(async () => {
        await i18n.changeLanguage('kn');
      });

      // English response arrives late
      await act(async () => {
        resolveEnglishCall({
          success: true,
          data: {
            formattedAddress: 'MG Road, English Response',
          },
        });
      });

      const addressInput = screen.getByTestId('citizen-address-input') as HTMLTextAreaElement;
      expect(addressInput.value).not.toBe('MG Road, English Response');
      expect(addressInput.value).toBe('');

      // Restore language back to English
      await act(async () => {
        await i18n.changeLanguage('en');
      });
    });

    it('preserves captured coordinates and authority routing, passing citizen address in createComplaint', async () => {
      vi.spyOn(api, 'getCategories').mockResolvedValue({
        success: true,
        data: {
          categories: [
            { category_id: 'cat-pothole', code: 'cat-pothole', name_en: 'Pothole & Road Damage', name_kn: 'ರಸ್ತೆ ಗುಂಡಿ' },
          ],
        },
      } as any);

      vi.spyOn(api, 'resolveAuthority').mockResolvedValue({
        success: true,
        data: {
          resolved: true,
          routing_confidence: 'HIGH',
          resolution_type: 'CONFIRMED_AUTHORITY',
          authority: { id: 'auth-blr-central-corp', name: 'Central City Corporation' },
          ward: { id: 'ward-blr-111', number: 111, name: 'Shantala Nagar', ward_source: 'official_polygon' },
          local_body: { id: 'lb-blr-central', name: 'Bengaluru Central Corporation' },
        },
      } as any);

      const mockCreateComplaint = vi.spyOn(api, 'createComplaint').mockResolvedValueOnce({
        success: true,
        data: {
          complaint: { id: 'comp-geocode-test' },
        },
      } as any);

      vi.spyOn(api, 'prepareHandoff').mockResolvedValueOnce({
        success: true,
        data: { id: 'comp-geocode-test', filing_package: {} },
      } as any);

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('routed-authority-name')).toHaveTextContent(/Central City Corporation/i);
      });

      // Citizen enters an address / landmark
      const addressInput = screen.getByTestId('citizen-address-input');
      fireEvent.change(addressInput, { target: { value: 'Near MG Road Metro Station Gate 2' } });

      const prepBtn = screen.getByTestId('prepare-package-button');
      await waitFor(() => {
        expect(prepBtn).not.toBeDisabled();
      });
      fireEvent.change(screen.getByTestId('description-input'), {target:{value:'A sample road defect'}});
      fireEvent.click(prepBtn);

      await waitFor(() => {
        expect(mockCreateComplaint).toHaveBeenCalledWith(
          expect.objectContaining({
            // Authoritative coordinates remain exact and unchanged
            locationLat: 12.9716,
            locationLng: 77.5946,
            // Citizen address submitted
            locationAddress: 'Near MG Road Metro Station Gate 2',
            // Authority and ward strictly from PostGIS resolver, not altered by geocoder
            localBodyId: 'lb-blr-central',
            wardId: 'ward-blr-111',
            wardSource: 'official_polygon',
          })
        );
      });
    });

    it('gracefully handles geocoding failure, preserving coordinate fallback and allowing package preparation', async () => {
      vi.spyOn(api, 'getCategories').mockResolvedValue({
        success: true,
        data: {
          categories: [
            { category_id: 'cat-pothole', code: 'cat-pothole', name_en: 'Pothole & Road Damage', name_kn: 'ರಸ್ತೆ ಗುಂಡಿ' },
          ],
        },
      } as any);

      vi.spyOn(api, 'resolveAuthority').mockResolvedValue({
        success: true,
        data: {
          resolved: true,
          routing_confidence: 'HIGH',
          resolution_type: 'CONFIRMED_AUTHORITY',
          authority: { id: 'auth-blr-central-corp', name: 'Central City Corporation' },
          ward: { id: 'ward-blr-111', number: 111, name: 'Shantala Nagar', ward_source: 'official_polygon' },
          local_body: { id: 'lb-blr-central', name: 'Bengaluru Central Corporation' },
        },
      } as any);

      const mockCreateComplaint = vi.spyOn(api, 'createComplaint').mockResolvedValueOnce({
        success: true,
        data: {
          complaint: { id: 'comp-fallback-test' },
        },
      } as any);

      vi.spyOn(api, 'prepareHandoff').mockResolvedValueOnce({
        success: true,
        data: { id: 'comp-fallback-test', filing_package: {} },
      } as any);

      // Simulate geocoding service disabled / 503 or network failure
      vi.spyOn(api, 'reverseGeocode').mockRejectedValueOnce({
        status: 503,
        code: 'GEOCODING_DISABLED',
        message: 'Geocoding service is currently disabled',
      });

      render(
        <BrowserRouter>
          <ReviewView
            initialAnalysis={{ category: 'cat-pothole', source: 'model' }}
            initialEvidence={{ locationLat: 12.9716, locationLng: 77.5946, locationSource: 'live_gps' }}
          />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('routed-authority-name')).toHaveTextContent(/Central City Corporation/i);
      });

      // Citizen clicks suggest address
      fireEvent.click(screen.getByTestId('suggest-address-button'));

      await waitFor(() => {
        // Shows inline notice that address lookup failed/unavailable
        expect(screen.getByTestId('address-error-notice')).toBeInTheDocument();
      });

      // Preparation must still work smoothly using the existing coordinate fallback!
      const prepBtn = screen.getByTestId('prepare-package-button');
      await waitFor(() => {
        expect(prepBtn).not.toBeDisabled();
      });
      fireEvent.change(screen.getByTestId('description-input'), {target:{value:'A sample road defect'}});
      fireEvent.click(prepBtn);

      await waitFor(() => {
        expect(mockCreateComplaint).toHaveBeenCalledWith(
          expect.objectContaining({
            locationLat: 12.9716,
            locationLng: 77.5946,
            // Falls back to existing ward/coordinate address string
            locationAddress: 'Ward 111 (Shantala Nagar), Bengaluru Central Corporation',
          })
        );
      });
    });
  });

  describe('Issue-Location Integrity & Gallery Upload Disambiguation (Phase 2)', () => {
    let watchSuccessCb: ((pos: any) => void) | null = null;
    let watchErrorCb: ((err: any) => void) | null = null;

    beforeEach(() => {
      sessionStorage.clear();
      vi.restoreAllMocks();
      i18n.changeLanguage('en');

      watchSuccessCb = null;
      watchErrorCb = null;

      Object.defineProperty(navigator, 'geolocation', {
        value: {
          watchPosition: vi.fn((success: any, error: any) => {
            watchSuccessCb = success;
            watchErrorCb = error;
            return 999;
          }),
          clearWatch: vi.fn(),
          getCurrentPosition: vi.fn(),
        },
        configurable: true,
        writable: true,
      });

      vi.spyOn(imageProcessor, 'prepareImageForUpload').mockResolvedValue({
        base64: 'data:image/jpeg;base64,/9j/testValidBase64',
        sizeBytes: 2048,
        width: 1024,
        height: 768,
        blob: new Blob([], { type: 'image/jpeg' }),
      });
    });

    it('1. gallery upload with active GPS resets coords to null and sets locationSource to unknown with clear gallery location prompt', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Active GPS fix arrives while camera is active
      act(() => {
        watchSuccessCb?.({
          coords: { latitude: 12.9352, longitude: 77.6245, accuracy: 8 },
        });
      });

      expect(screen.getAllByText(/High Accuracy/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/12\.93520° N, 77\.62450° E/i)).toBeInTheDocument();
      expect(screen.getByText('live_gps')).toBeInTheDocument();

      // Citizen uploads from gallery instead of capturing in-app
      const file = new File(['fake-bytes'], 'gallery.jpg', { type: 'image/jpeg' });
      const fileInput = screen.getByTestId('photo-file-input');
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      // Coordinates reset to null and source becomes unknown
      expect(screen.getByText(/Imported file \(not live-captured\)/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Location Unknown/i).length).toBeGreaterThan(0);
      expect(screen.getByText('unknown')).toBeInTheDocument();
      expect(screen.getByTestId('gallery-location-notice')).toBeInTheDocument();
      expect(screen.getByText(/Photos uploaded from your device gallery were taken in the past/i)).toBeInTheDocument();
      expect(screen.getByTestId('open-map-for-gallery-button')).toBeInTheDocument();
    });

    it('2. late GPS callbacks cannot repopulate an unconfirmed gallery upload', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Citizen selects gallery file
      const file = new File(['fake-bytes'], 'gallery.jpg', { type: 'image/jpeg' });
      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [file] } });
      });

      expect(screen.getByText('unknown')).toBeInTheDocument();

      // Later asynchronous GPS callback fires while viewing the gallery photo
      act(() => {
        watchSuccessCb?.({
          coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 5 },
        });
      });

      // Coordinates MUST NOT be repopulated from device GPS!
      expect(screen.getByText('unknown')).toBeInTheDocument();
      expect(screen.getAllByText(/Location Unknown/i).length).toBeGreaterThan(0);
      expect(screen.queryByText('live_gps')).not.toBeInTheDocument();
      expect(screen.queryByText(/12\.97160° N, 77\.59460° E/i)).not.toBeInTheDocument();
    });

    it('3. geolocation permission denial retains unknown location and permits explicit pin setting', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Geolocation error triggered (permission denied)
      act(() => {
        watchErrorCb?.({ code: 1, message: 'User denied Geolocation' });
      });

      expect(screen.getByText('unknown')).toBeInTheDocument();
      expect(screen.getAllByText(/Location Unknown/i).length).toBeGreaterThan(0);
      expect(screen.getByTestId('toggle-map-pin-button')).toBeInTheDocument();
    });

    it('4. map opening without selection leaves coordinates unselected and does not auto-commit center', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Open map picker
      fireEvent.click(screen.getByTestId('toggle-map-pin-button'));

      expect(screen.getByTestId('map-pin-container')).toBeInTheDocument();
      // Verifies explicit unselected state banner
      expect(screen.getByTestId('map-pin-unselected')).toHaveTextContent(/No pin placed\. Click on the map to select a location\./i);

      // Close map without placing pin
      fireEvent.click(screen.getByTestId('toggle-map-pin-button'));

      // Location remains unknown; default center was never selected
      expect(screen.getByText('unknown')).toBeInTheDocument();
      expect(screen.getAllByText(/Location Unknown/i).length).toBeGreaterThan(0);
    });

    it('5. explicit pin selection assigns coordinates, sets locationSource to map_pin, and clears gpsAccuracy', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Upload gallery photo first
      const file = new File(['fake-bytes'], 'gallery.jpg', { type: 'image/jpeg' });
      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [file] } });
      });

      // Open map picker from gallery notice
      fireEvent.click(screen.getByTestId('open-map-for-gallery-button'));
      expect(screen.getByTestId('map-pin-container')).toBeInTheDocument();

      // Citizen clicks on map to select coordinates
      fireEvent.click(screen.getByTestId('simulate-map-click'));

      // Close map picker to inspect confirmed coordinates in location card
      fireEvent.click(screen.getByTestId('toggle-map-pin-button'));

      expect(screen.getByText(/12\.92500° N, 77\.58500° E/i)).toBeInTheDocument();
      expect(screen.getByText('map_pin')).toBeInTheDocument();
      // Accuracy is cleared for map pins
      expect(screen.queryByText(/Accuracy:/i)).not.toBeInTheDocument();

      // Gallery notice confirms the location has been set
      expect(screen.getByText(/Issue location confirmed via map pin/i)).toBeInTheDocument();

      // Subsequent GPS callback does NOT overwrite confirmed map pin
      act(() => {
        watchSuccessCb?.({
          coords: { latitude: 12.9999, longitude: 77.5555, accuracy: 3 },
        });
      });

      expect(screen.getByText(/12\.92500° N, 77\.58500° E/i)).toBeInTheDocument();
      expect(screen.getByText('map_pin')).toBeInTheDocument();
    });

    it('6. replacing a photo switches between gallery and in-app camera mode cleanly', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // 1. Upload gallery file
      const file = new File(['fake-bytes'], 'gallery.jpg', { type: 'image/jpeg' });
      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [file] } });
      });

      expect(screen.getByText(/Imported file \(not live-captured\)/i)).toBeInTheDocument();
      expect(screen.getByText('unknown')).toBeInTheDocument();

      // 2. Click Retake -> switches back to camera mode
      const retakeBtn = screen.getByRole('button', { name: /Retake/i });
      fireEvent.click(retakeBtn);

      expect(screen.getByText(/Captured in-app/i)).toBeInTheDocument();

      // 3. Upload gallery file again -> switches cleanly back to imported mode
      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [file] } });
      });

      expect(screen.getByText(/Imported file \(not live-captured\)/i)).toBeInTheDocument();
      expect(screen.getByText('unknown')).toBeInTheDocument();
    });

    it('7. returning between capture and review preserves saved evidence, coordinates, and description', async () => {
      // Citizen captured evidence and entered description previously
      sessionStorage.setItem(
        'current_evidence',
        JSON.stringify({
          image: 'data:image/jpeg;base64,/9j/testReturnCapture',
          isLiveCaptured: false,
          locationSource: 'map_pin',
          gpsLat: 12.9500,
          gpsLng: 77.5500,
          gpsAccuracy: null,
          timestamp: '2026-10-19T10:00:00Z',
        })
      );
      sessionStorage.setItem('current_description', 'Pothole near market entrance');

      const { unmount } = render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // CaptureView restores evidence, map_pin source, coords, and description
      expect(screen.getByText(/Imported file \(not live-captured\)/i)).toBeInTheDocument();
      expect(screen.getByText(/12\.95000° N, 77\.55000° E/i)).toBeInTheDocument();
      expect(screen.getByText('map_pin')).toBeInTheDocument();
      expect((screen.getByTestId('capture-description-input') as HTMLTextAreaElement).value).toBe(
        'Pothole near market entrance'
      );

      unmount();

      // ReviewView also reads and displays the same preserved state
      render(
        <BrowserRouter>
          <ReviewView />
        </BrowserRouter>
      );

      expect(screen.getByTestId('location-coordinates')).toHaveTextContent('12.95000° N, 77.55000° E');
      expect(screen.getByText(/Manually selected location/i)).toBeInTheDocument();
      expect((screen.getByTestId('description-input') as HTMLTextAreaElement).value).toBe(
        'Pothole near market entrance'
      );

      // Citizen can open the map pin picker on ReviewView to adjust the pin
      const toggleReviewMapBtn = screen.getByTestId('toggle-review-map-pin-button');
      expect(toggleReviewMapBtn).toBeInTheDocument();
      fireEvent.click(toggleReviewMapBtn);

      expect(screen.getByTestId('review-map-picker-wrapper')).toBeInTheDocument();
      expect(screen.getByTestId('map-pin-container')).toBeInTheDocument();

      // Adjust pin
      const simBtn = screen.getByTestId('simulate-map-click');
      simBtn.dataset.lat = '12.960000';
      simBtn.dataset.lng = '77.560000';
      fireEvent.click(simBtn);

      // Coordinates updated on ReviewView
      expect(screen.getByTestId('location-coordinates')).toHaveTextContent('12.96000° N, 77.56000° E');
    });
  });
});
