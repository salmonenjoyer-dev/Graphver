import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import App from './App';

const host = document.getElementById('root');
if (!host) throw new Error('Root element is missing.');

createRoot(host).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
