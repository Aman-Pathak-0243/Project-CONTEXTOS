import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@presentation/components/App';
import { createAppServices } from '@presentation/composition-root';
import { ServicesProvider } from '@presentation/services-context';
import './presentation/styles/tokens.css';
import './presentation/styles/global.css';

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Root element #root not found');
}

// The composition root is invoked once, here, at the app boundary (ADR-0001). It is awaited
// (top-level await, ES2022 build target) because store selection probes real capabilities —
// SQLite/OPFS worker boot with automatic fallback (ADR-0011). index.html shows a static
// placeholder until this resolves, so there is never a blank or broken screen.
const services = await createAppServices();

createRoot(rootElement).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <App />
    </ServicesProvider>
  </StrictMode>,
);
