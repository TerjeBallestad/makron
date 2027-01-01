import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { ToastStack } from '@terjeballestad/bob';
import './app.css';
import { App } from './components/App';
import { queries } from './server';
import { toastManager } from './toast';

ReactDOM.createRoot(document.getElementById('tt-root')!).render(
  <ToastStack toastManager={toastManager} timeout={2400}>
    <QueryClientProvider client={queries}>
      <App />
    </QueryClientProvider>
  </ToastStack>,
);
