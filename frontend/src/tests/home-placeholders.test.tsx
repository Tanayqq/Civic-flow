import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { HomeView } from '../features/home/HomeView';
import { api } from '../services/api';

afterEach(() => { vi.restoreAllMocks(); });

it.each([['one category', [{ category_id: 'c1', code: 'open_manhole', name_en: 'Open Manholes' }]], ['an empty list', []]])(
  'holds space while categories load and stops once %s arrives', async (_name, categories) => {
    let answer!: (value: any) => void;
    vi.spyOn(api, 'getCategories').mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const { container } = render(<MemoryRouter><HomeView /></MemoryRouter>);
    const placeholders = () => container.querySelectorAll('div[aria-hidden="true"]').length;
    expect(placeholders()).toBe(5);
    await act(async () => answer({ data: { categories } }));
    expect(placeholders()).toBe(0);
    expect(screen.queryAllByRole('heading', { name: 'Open Manholes' })).toHaveLength(categories.length);
  });
