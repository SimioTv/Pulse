import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { getSettings, onSettingsChange } from './state/settings';
import { applyAppearance } from './ui/theme/appearance';
import './ui/theme/tokens.css';
import './ui/theme/app.css';

applyAppearance(getSettings());
onSettingsChange((s) => applyAppearance(s));
if (!location.hash) history.replaceState(null, '', '#/home');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
