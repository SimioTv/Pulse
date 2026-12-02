import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { getSettings, onSettingsChange } from './state/settings';
import { applyAppearance } from './ui/theme/appearance';
import { resolveLang, setLang } from './i18n';
import './ui/theme/tokens.css';
import './ui/theme/app.css';

setLang(resolveLang(getSettings().language));
applyAppearance(getSettings());
onSettingsChange((s, prev) => {
  applyAppearance(s);
  // Changer de langue recharge l'interface (la lecture, gérée par le service natif, continue).
  if (s.language !== prev.language) location.reload();
});
if (!location.hash) history.replaceState(null, '', '#/home');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
