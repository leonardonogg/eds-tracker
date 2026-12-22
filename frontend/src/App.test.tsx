import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the EDs Tracker heading', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: /EDs Tracker/i }),
    ).toBeInTheDocument();
  });
});
