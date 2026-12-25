import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { initFontSize } from './fontSize';
import App from './App';

initFontSize();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
