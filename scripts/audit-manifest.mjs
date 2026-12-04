#!/usr/bin/env node
/**
 * Contrôle de sécurité du manifeste Android final (après fusion des bibliothèques) :
 * seuls les composants attendus peuvent être accessibles aux autres applications.
 * Lancé par la compilation automatique après la construction de l'APK.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Composants volontairement exposés : l'écran principal et le service de lecture
// (écran verrouillé, Bluetooth, montre, Android Auto — protégé par CallerValidator).
const ALLOWED_EXPORTED = new Set([
  '.MainActivity',
  'app.pulse.mobile.MainActivity',
  'app.pulse.mobile.bridge.PlaybackService',
]);

function find(dir, name) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      const hit = find(p, name);
      if (hit) return hit;
    } else if (entry === name && p.includes('merged_manifest')) return p;
  }
  return null;
}

const root = process.argv[2] ?? 'android/app/build/intermediates';
const path = find(root, 'AndroidManifest.xml');
if (!path) {
  console.error('Manifeste fusionné introuvable');
  process.exit(1);
}
const xml = readFileSync(path, 'utf8');
const problems = [];

const tag = /<(activity|activity-alias|service|receiver|provider)\b([^>]*)>/g;
let m;
console.log(`Manifeste : ${path}`);
while ((m = tag.exec(xml))) {
  const attrs = m[2];
  const name = /android:name="([^"]+)"/.exec(attrs)?.[1] ?? '?';
  const exported = /android:exported="true"/.test(attrs);
  const permission = /android:permission="([^"]+)"/.exec(attrs)?.[1];
  if (!exported) continue;
  const ok = ALLOWED_EXPORTED.has(name) || permission !== undefined;
  console.log(`${ok ? 'ok   ' : 'ALERTE'} ${m[1]} ${name}${permission ? ` (permission ${permission})` : ''}`);
  if (!ok) problems.push(name);
}
// Autorisations que Pulse ne doit jamais demander (ni elle, ni une bibliothèque) : localisation, recherche
// d'appareils, micro, caméra, contacts, SMS, fichiers du téléphone. Le mode voiture n'utilise que BLUETOOTH_CONNECT.
const FORBIDDEN_PERMISSIONS = [
  'ACCESS_FINE_LOCATION',
  'ACCESS_COARSE_LOCATION',
  'ACCESS_BACKGROUND_LOCATION',
  'BLUETOOTH_SCAN',
  'BLUETOOTH_ADVERTISE',
  'RECORD_AUDIO',
  'CAMERA',
  'READ_CONTACTS',
  'READ_SMS',
  'READ_PHONE_STATE',
  'READ_EXTERNAL_STORAGE',
  'MANAGE_EXTERNAL_STORAGE',
];
const perm = /<uses-permission(?:-sdk-23)?\b[^>]*android:name="android\.permission\.([A-Z_]+)"/g;
while ((m = perm.exec(xml))) {
  if (FORBIDDEN_PERMISSIONS.includes(m[1])) problems.push(`permission ${m[1]}`);
}
if (/android:allowBackup="true"/.test(xml)) problems.push('allowBackup="true"');
if (/android:usesCleartextTraffic="true"/.test(xml)) problems.push('usesCleartextTraffic="true"');
if (/android:debuggable="true"/.test(xml) && process.env.PULSE_RELEASE) problems.push('debuggable en version finale');

if (problems.length) {
  console.error(`\nComposants ou réglages non prévus : ${problems.join(', ')}`);
  process.exit(1);
}
console.log('\nManifeste conforme.');
