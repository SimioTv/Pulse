#!/usr/bin/env node
/**
 * Applique l'identité et le durcissement de Pulse au projet Android généré par Capacitor.
 * Utilisé par build-apk.ps1 (Windows) et par la compilation automatique GitHub (Linux).
 *
 *  1. copie android-overlay/ dans android/ (icônes, écran de démarrage, thème, règles de sécurité) ;
 *  2. manifeste : pas de sauvegarde cloud ni de transfert, réseau HTTPS uniquement ;
 *  3. numéro de version de l'app = version de package.json (ex. 0.5.0 → code 500) ;
 *  4. licences : la compilation échoue si une dépendance Android arrive avec une licence non prévue
 *     (plugin Licensee de Cash App), pour que la page Licences reste complète ;
 *  5. les licences propres à Windows (composants Rust) ne sont pas copiées dans l'APK.
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// 4. Licences des dépendances Android vérifiées à chaque compilation.
// Nouvelle licence qui fait échouer la compilation : l'ajouter ici ET dans la page Licences / THIRD-PARTY-NOTICES.
const LICENSEE = '1.14.1';
const rootGradlePath = join(android, 'build.gradle');
let rootGradle = readFileSync(rootGradlePath, 'utf8');
if (!rootGradle.includes('licensee-gradle-plugin')) {
  rootGradle = rootGradle.replace(
    /(classpath 'com\.android\.tools\.build:gradle:[^']+')/,
    `$1\n        classpath 'app.cash.licensee:licensee-gradle-plugin:${LICENSEE}'`,
  );
  if (!rootGradle.includes('licensee-gradle-plugin')) fail('build.gradle : emplacement du plugin Licensee introuvable');
  writeFileSync(rootGradlePath, rootGradle);
}
let appGradle = readFileSync(gradlePath, 'utf8');
if (!appGradle.includes('app.cash.licensee')) {
  appGradle = appGradle.replace(
    "apply plugin: 'com.android.application'",
    `apply plugin: 'com.android.application'
apply plugin: 'app.cash.licensee'

licensee {
    allow('Apache-2.0')
    allow('MIT')
    allow('BSD-3-Clause')
}
// Vérifié à chaque compilation (et pas seulement avec « gradlew check »).
tasks.named('preBuild') { dependsOn 'licensee' }`,
  );
  if (!appGradle.includes('app.cash.licensee')) fail('app/build.gradle : emplacement du plugin Licensee introuvable');
  writeFileSync(gradlePath, appGradle);
}

// 5. Pas de licences Windows dans l'APK (copiées par « cap sync » depuis dist/).
rmSync(join(android, 'app', 'src', 'main', 'assets', 'public', 'licenses', 'THIRD-PARTY-NOTICES-windows.txt'), {
  force: true,
});

console.log(`Identité Pulse appliquée · version ${version} (code ${code})`);
