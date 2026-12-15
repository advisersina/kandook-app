import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { AppProvider } from './store/AppStore';
import { ToastProvider } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';

const rootEl = document.getElementById('root')!;

let appMounted = false;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showDiagnostic(err: unknown): void {
  if (appMounted) return;
  const message =
    err instanceof Error
      ? `${err.name}: ${err.message}\n${err.stack ?? ''}`
      : String(err);
  rootEl.innerHTML = `<div dir="rtl" style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,sans-serif;color:#155447;text-align:center;"><div style="max-width:460px;width:100%;"><p style="font-size:17px;font-weight:700;color:#004D40;">مکدان</p><p style="margin-top:8px;font-size:14px;">خطا در بارگذاری اپلیکیشن</p><pre style="margin-top:12px;font-size:11px;white-space:pre-wrap;word-break:break-word;text-align:left;direction:ltr;background:#f3f1e8;padding:12px;border-radius:8px;max-height:240px;overflow:auto;">${escapeHtml(message)}</pre><p style="margin-top:12px;font-size:12px;color:#6b6b6b;">مرورگر را ببندید و دوباره باز کنید.</p></div></div>`;
}

window.addEventListener('error', (event) => {
  showDiagnostic(event.error ?? event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  showDiagnostic(event.reason);
});

const failSafe = window.setTimeout(() => {
  showDiagnostic(new Error('React did not mount within 3 seconds'));
}, 3000);

try {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <ErrorBoundary>
        <HashRouter>
          <ToastProvider>
            <AppProvider>
              <App />
            </AppProvider>
          </ToastProvider>
        </HashRouter>
      </ErrorBoundary>
    </React.StrictMode>,
  );
  window.setTimeout(() => {
    appMounted = true;
    window.clearTimeout(failSafe);
  }, 0);
} catch (err) {
  showDiagnostic(err);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    } catch {
      // ignore
    }
    if (import.meta.env.PROD) {
      try {
        await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      } catch {
        // ignore
      }
    }
  });
}
