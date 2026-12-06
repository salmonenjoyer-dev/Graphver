import { StrictMode, Suspense, lazy, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { ShareView } from './components/ShareView';
import { readBootMode } from './lib/share';

/**
 * The studio is a separate chunk: a share or embed URL boots the read-only view
 * without downloading Monaco, the studio shell, the library or the draft code.
 * Clicking "Open in studio" is what fetches it.
 */
const Studio = lazy(() => import('./App'));

function Root() {
  const [studio, setStudio] = useState(() => readBootMode() === 'studio');

  if (!studio) return <ShareView onOpenStudio={() => setStudio(true)} />;

  return (
    <Suspense fallback={<div className="boot" aria-hidden="true" />}>
      <Studio />
    </Suspense>
  );
}

const host = document.getElementById('root');
if (!host) throw new Error('Root element is missing.');

createRoot(host).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
