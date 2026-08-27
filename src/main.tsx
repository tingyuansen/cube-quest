import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Being installable and working offline is a bonus, never a requirement. Some
// browsers and embedded webviews refuse service workers outright, and private
// windows often do too — the app is perfectly usable without one, so a refusal
// must not surface as an error.
//
// Registered by hand rather than through workbox-window: the generated worker
// already claims clients and skips waiting, so it updates in the background and
// the new version is used at the next launch — no reload dropped on a child
// mid-solve — and this keeps a whole library out of the bundle.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // relative to the page, so it works from whatever directory this is served from
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* no offline caching here; everything else still works */
    });
  });
}
