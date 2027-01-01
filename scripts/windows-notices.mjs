#!/usr/bin/env node
/**
 * Génère public/licenses/THIRD-PARTY-NOTICES-windows.txt : les composants Rust livrés dans Pulse pour Windows
 * (Tauri, keyring… et leurs dépendances), avec leur licence, leurs lignes de copyright et le texte complet de
 * chaque licence. Les versions viennent de windows/Cargo.lock (exactement ce qui est compilé).
 *
 *   node scripts/windows-notices.mjs          écrit le fichier
 *   node scripts/windows-notices.mjs --check  échoue si le fichier n'est plus à jour (CI)
 *
 * Seules les dépendances embarquées dans l'exécutable sont listées (pas les outils de compilation).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'licenses', 'THIRD-PARTY-NOTICES-windows.txt');

const meta = JSON.parse(
  execFileSync(
    'cargo',
    // Sans --locked : le numéro de version de Pulse change à chaque version ; les dépendances restent figées.
    ['metadata', '--format-version', '1', '--filter-platform', 'x86_64-pc-windows-msvc'],
    { cwd: join(root, 'windows'), maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' },
  ),
);

// Dépendances « normales » atteignables depuis Pulse (les dépendances de compilation sont exclues).
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const pkgs = new Map(meta.packages.map((p) => [p.id, p]));
const seen = new Set();
const stack = [meta.resolve.root];
while (stack.length) {
  const id = stack.pop();
  if (seen.has(id)) continue;
  seen.add(id);
  for (const d of nodes.get(id).deps) {
    if (d.dep_kinds.some((k) => k.kind === null || k.kind === 'normal')) stack.push(d.pkg);
  }
}
seen.delete(meta.resolve.root);

const LICENSE_FILE = /^(licen[cs]e|copying|notice|copyright)/i;
const texts = new Map(); // texte normalisé -> { text, crates }
const entries = [];
for (const id of seen) {
  const p = pkgs.get(id);
  const dir = dirname(p.manifest_path);
  const files = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => LICENSE_FILE.test(f))
        .sort()
    : [];
  const copyrights = new Set();
  const refs = [];
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim();
    for (const line of text.split('\n')) {
      const l = line.trim();
      if (/^copyright\b/i.test(l) && !/\[yyyy\]|\{yyyy\}|<year>|\[name of copyright owner\]/i.test(l))
        copyrights.add(l);
    }
    const key = text.replace(/\s+/g, ' ');
    if (!texts.has(key)) texts.set(key, { text, n: texts.size + 1, crates: [] });
    const t = texts.get(key);
    t.crates.push(`${p.name} ${p.version}`);
    refs.push(t.n);
  }
  entries.push({ p, copyrights: [...copyrights], refs: [...new Set(refs)] });
}
// Paquet publié sans fichier de licence : même texte qu'un autre composant sous le même identifiant SPDX.
for (const e of entries) {
  if (e.refs.length) continue;
  const twin = entries.find((o) => o.refs.length === 1 && o.p.license === e.p.license);
  if (twin) e.refs = twin.refs;
}
entries.sort((a, b) => a.p.name.localeCompare(b.p.name) || a.p.version.localeCompare(b.p.version));

const lines = [
  'Pulse pour Windows — composants Rust et licences / Rust components and licenses',
  '='.repeat(78),
  '',
  `${entries.length} composants embarqués dans pulse.exe (versions de windows/Cargo.lock).`,
  'Les composants sous MPL-2.0 sont utilisés sans modification ; leur code source est disponible',
  'à l’adresse indiquée et sur https://crates.io (Mozilla Public License 2.0, §3.2).',
  '',
];
for (const { p, copyrights, refs } of entries) {
  lines.push(`${p.name} ${p.version}`);
  lines.push(`  Licence / License: ${p.license ?? p.license_file ?? 'voir texte / see text'}`);
  const src = p.repository ?? `https://crates.io/crates/${p.name}`;
  lines.push(`  Source: ${src}`);
  for (const c of copyrights) lines.push(`  ${c}`);
  if (!copyrights.length && p.authors?.length) lines.push(`  Auteurs / Authors: ${p.authors.join(', ')}`);
  lines.push(
    `  Texte(s) / Text(s): ${refs.length ? refs.map((n) => `[${n}]`).join(' ') : 'licence standard ci-dessous selon l’identifiant SPDX / standard text per SPDX id'}`,
  );
  lines.push('');
}
lines.push('='.repeat(78), 'Textes des licences / License texts', '='.repeat(78), '');
for (const t of [...texts.values()].sort((a, b) => a.n - b.n)) {
  lines.push(
    `[${t.n}] — ${t.crates.length > 6 ? `${t.crates.slice(0, 6).join(', ')}… (+${t.crates.length - 6})` : t.crates.join(', ')}`,
  );
  lines.push('-'.repeat(78), t.text, '');
}
const result = lines.join('\n') + '\n';

if (process.argv.includes('--check')) {
  const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
  if (current !== result) {
    console.error('THIRD-PARTY-NOTICES-windows.txt n’est plus à jour : lancez node scripts/windows-notices.mjs');
    process.exit(1);
  }
  console.log(`Licences Windows à jour (${entries.length} composants).`);
} else {
  writeFileSync(out, result);
  console.log(`${entries.length} composants, ${texts.size} textes de licence → ${out}`);
}
