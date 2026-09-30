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

  it('renders HomeView with Bengaluru pilot banner and categories', () => {
    render(
      <BrowserRouter>
        <HomeView />
      </BrowserRouter>
    );

    expect(screen.getByText(/Bengaluru Civic Redressal/i)).toBeInTheDocument();
    expect(screen.getByText(/How CivicFlow Works/i)).toBeInTheDocument();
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
        <ReviewView />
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
});
