import React from 'react';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { Sidebar } from './Sidebar';

describe('Sidebar Component', () => {
  test('renders the sidebar with collapsed=false', () => {
    render(
      <BrowserRouter>
        <Sidebar collapsed={false} currentPath="/dashboard" />
      </BrowserRouter>
    );
    
    // Check for dashboard link
    expect(screen.getByText(/dashboard/i)).toBeInTheDocument();
  });
  
  test('renders the sidebar with collapsed=true', () => {
    render(
      <BrowserRouter>
        <Sidebar collapsed={true} currentPath="/dashboard" />
      </BrowserRouter>
    );
    
    // In collapsed mode, we expect tooltips to be enabled
    const navItems = document.querySelectorAll('[data-tooltip-id]');
    expect(navItems.length).toBeGreaterThan(0);
  });
}); 