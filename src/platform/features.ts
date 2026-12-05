import { isDesktop } from './desktop';

/**
 * Fonctions propres au téléphone, masquées dans Pulse pour Windows :
 * téléchargements hors ligne, mode voiture (Bluetooth), égaliseur du système, qualité en données mobiles.
 */
const desktop = isDesktop();

export const FEATURES = {
  downloads: !desktop,
  car: !desktop,
  equalizer: !desktop,
  mobileData: !desktop,
} as const;
