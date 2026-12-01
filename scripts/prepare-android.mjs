#!/usr/bin/env node
/**
 * Applique l'identité et le durcissement de Pulse au projet Android généré par Capacitor.
 * Utilisé par build-apk.ps1 (Windows) et par la compilation automatique GitHub (Linux).
 *
 *  1. copie android-overlay/ dans android/ (icônes, écran de démarrage, thème, règles de sécurité) ;
 *  2. manifeste : pas de sauvegarde cloud ni de transfert, réseau HTTPS uniquement ;
 *  3. numéro de version de l'app = version de package.json (ex. 0.5.0 → code 500).
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const android = join(root, 'android');

function fail(message) {
  console.error(`ERREUR : ${message}`);
  process.exit(1);
}

if (!existsSync(join(android, 'app'))) fail('projet Android introuvable : lance « npx cap add android » d’abord.');

// 1. Identité visuelle et ressources de sécurité
cpSync(join(root, 'android-overlay'), android, { recursive: true, force: true });

// 2. Manifeste
const manifestPath = join(android, 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = readFileSync(manifestPath, 'utf8');
manifest = manifest.replace('android:allowBackup="true"', 'android:allowBackup="false"');
if (!manifest.includes('networkSecurityConfig')) {
  manifest = manifest.replace(
    '<application',
    '<application android:networkSecurityConfig="@xml/pulse_network_security" android:dataExtractionRules="@xml/pulse_data_extraction_rules" android:fullBackupContent="false"',
  );
}
writeFileSync(manifestPath, manifest);

// 3. Version
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const parts = version.split('.').map((n) => Number.parseInt(n, 10));
if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 99)) {
  fail(`version « ${version} » invalide dans package.json (format attendu : X.Y.Z, chaque nombre de 0 à 99).`);
}
const code = parts[0] * 10000 + parts[1] * 100 + parts[2];
const gradlePath = join(android, 'app', 'build.gradle');
const gradle = readFileSync(gradlePath, 'utf8')
  .replace(/versionCode\s+\d+/, `versionCode ${code}`)
  .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
writeFileSync(gradlePath, gradle);

console.log(`Identité Pulse appliquée · version ${version} (code ${code})`);
