import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../i18n';
import { HomeView } from '../features/home/HomeView';
import { CaptureView } from '../features/capture/CaptureView';
import { ReviewView } from '../features/review/ReviewView';
import { HandoffView } from '../features/handoff/HandoffView';
import { ComplaintDetailView } from '../features/complaints/ComplaintDetailView';
import { LanguageSwitch } from '../components/ui/LanguageSwitch';

describe('Frontend Screen Skeletons & Bilingual UI (Phase 1)', () => {
  beforeEach(() => {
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
    expect(screen.getByText(/Accuracy/i)).toBeInTheDocument();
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

    expect(screen.getByText(/Official Filing Steps/i)).toBeInTheDocument();
    expect(screen.getByText(/I've Filed It in Sahaaya/i)).toBeInTheDocument();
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
    expect(screen.getByText(/Official Filing Steps/i)).toBeInTheDocument();
    expect(screen.getByText(/Copy your formatted complaint summary below/i)).toBeInTheDocument();
  });

  it('renders HandoffView with link button only when verified URL exists', () => {
    render(
      <BrowserRouter>
        <HandoffView
          handoffPackage={{
            channelUrl: 'https://verified-portal.example.gov.in',
            channelEndpoint: 'https://verified-portal.example.gov.in',
            channelVerified: true,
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
          }}
        />
      </BrowserRouter>
    );

    const callBtn = screen.getByTestId('handoff-call-button');
    expect(callBtn).toBeInTheDocument();
    expect(callBtn).toHaveAttribute('href', 'tel:1916');
    expect(screen.getByText(/Call 1916/i)).toBeInTheDocument();
  });

  it('shows call button and verification notice in development when channel is UNVERIFIED', () => {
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

    const callBtn = screen.getByTestId('handoff-call-button');
    expect(callBtn).toBeInTheDocument();
    expect(callBtn).toHaveAttribute('href', 'tel:1533');
    expect(screen.getByTestId('authority-unverified-notice')).toBeInTheDocument();
    expect(screen.getByText(/Authority details are being verified/i)).toBeInTheDocument();
  });

  it('renders ComplaintDetailView with honest timeline', () => {
    render(
      <BrowserRouter>
        <ComplaintDetailView />
      </BrowserRouter>
    );

    expect(screen.getByText(/Honest Status Timeline/i)).toBeInTheDocument();
    expect(screen.getByText(/Official Grievance Reference/i)).toBeInTheDocument();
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
        <ReviewView initialAnalysis={{ category: 'cat-pothole', source: 'model' }} />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('no-authorities-configured-notice')).toBeInTheDocument();
      expect(screen.getByText(/Civic Authorities Not Configured/i)).toBeInTheDocument();
      expect(screen.getByText(/NEEDS MANUAL CHECK/i)).toBeInTheDocument();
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
});

