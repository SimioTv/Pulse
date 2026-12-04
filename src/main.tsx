import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { openVault } from './platform/vault';
import { migrateExtras } from './state/offlineExtras';
import { getSettings, onSettingsChange } from './state/settings';
import { applyAppearance } from './ui/theme/appearance';
import { applySystemBars, getSystemInfo, initSystemUi, onSystemChange } from './platform/systemUi';
import { resolveLang, setLang } from './i18n';
import './ui/theme/tokens.css';
import './ui/theme/app.css';

setLang(resolveLang(getSettings().language));
function applyTheme() {
  const shown = applyAppearance(getSettings(), getSystemInfo());
  applySystemBars(shown.light, shown.bg);
}
applyTheme();
onSystemChange(applyTheme);
initSystemUi();
onSettingsChange((s, prev) => {
  applyTheme();
  // Changer de langue recharge l'interface (la lecture, gérée par le service natif, continue).
  if (s.language !== prev.language) location.reload();
});
if (!location.hash) history.replaceState(null, '', '#/home');

// Les données personnelles (chiffrées) sont déchiffrées avant d'afficher l'app.
void openVault({
  exact: {
    server: 'pulse.lastServer',
    session: 'pulse.lastSession',
    opened: 'pulse.opened',
    pins: 'pulse.pins',
    'offline-legacy': 'pulse.offline',
  },
  prefixes: { 'offline:': 'pulse.offline:' },
}).finally(() => {
  void migrateExtras();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
