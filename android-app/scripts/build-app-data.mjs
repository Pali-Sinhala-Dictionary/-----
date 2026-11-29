// =====================================================================
// Android / Windows ඇප් සඳහා ශබ්දකෝෂ දත්ත කලින්ම සකස් කිරීම (build එකේදී පමණි)
// ---------------------------------------------------------------------
// වෙබ් අඩවිය දිගටම zip ගොනු භාවිත කරයි — මෙය ඇප් එක ඇතුළේ ඇති www/data ගොනු පමණක් සාදයි.
// ඔබ කළ යුත්තේ කලින් පරිදිම dictionary.zip / sinhala_english.zip / inflections.zip
// upload කිරීම පමණයි; ඇප් build එක මෙය ස්වයංක්‍රීයව ධාවනය කරයි.
//
// සාදන ගොනු (www/data/):
//   manifest.json            — ගොනු ලැයිස්තුව
//   <dict>-core.json         — සෙවීමට අවශ්‍ය කොටස (id, වචනය, කෙටි ව්‍යාකරණය, තේරුම)
//                              + අකාරාදි පිළිවෙළ (ක්ෂණික prefix සෙවුම සඳහා). ඇප් එක විවෘත වන විට මෙය පමණි.
//   pali-d-<n>.json          — ඉතිරි විස්තර (පද බෙදීම, සංඥා නාම, ව්‍යාකරණ, නිරුක්ති);
//                              වචනයක් පෙන්වන විට අදාළ කොටස පමණක් කියවයි
//   infl-forms.txt           — වර නැගුණු සෑම රූපයක්ම සහ එහි මූල වචන
//   infl-h-<n>.csv           — වර නැගීම් පේළි, මූල වචනය අනුව කොටස් කර; වචනයක් සොයන විට
//                              අදාළ කොටස පමණක් කියවයි
//
// CSV parse නීති script.js හි "@@app-data-shared" කොටසෙන්ම ගනී — වෙබ් අඩවියට සමාන ප්‍රතිඵල.
// =====================================================================
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

export const DETAIL_SHARDS = 64;
export const INFL_SHARDS = 64;

// --- script.js හි පොදු parse ශ්‍රිත ---
function loadShared(root) {
  const src = readFileSync(join(root, 'script.js'), 'utf8');
  const a = src.indexOf('// @@app-data-shared-begin');
  const b = src.indexOf('// @@app-data-shared-end');
  if (a < 0 || b < a) throw new Error('build-app-data: @@app-data-shared markers not found in script.js');
  const code = src.slice(a, b);
  // eslint-disable-next-line no-new-func
  return new Function(code + '\nreturn { parseCSV, appDataShard };')();
}

// --- zip එකේ පළමු ගොනුව (script.js හි locateFirstZipEntry ට සමාන) ---
function unzipFirst(buf) {
  const len = buf.length;
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip (EOCD missing)');
  const cd = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cd) !== 0x02014b50) throw new Error('zip central directory missing');
  const method = buf.readUInt16LE(cd + 10);
  const compSize = buf.readUInt32LE(cd + 20);
  const lho = buf.readUInt32LE(cd + 42);
  if (buf.readUInt32LE(lho) !== 0x04034b50) throw new Error('zip local header missing');
  const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
  const data = buf.subarray(start, start + compSize);
  if (method === 0) return Buffer.from(data);
  if (method === 8) return inflateRawSync(data);
  throw new Error('unsupported zip method ' + method);
}

function readZipText(root, name) {
  const p = join(root, name);
  if (!existsSync(p)) return null;
  return unzipFirst(readFileSync(p)).toString('utf8');
}

const lc = (w) => (w || '').toLowerCase();

function buildDict(shared, root, out, id, zipName, withDetails) {
  const text = readZipText(root, zipName);
  if (text === null) { console.warn(`build-app-data: ${zipName} not found — skipped`); return null; }
  const items = shared.parseCSV(text);
  if (!items.length) throw new Error(`build-app-data: ${zipName} produced no entries`);

  const rows = items.map(it => [it.id, it.word, it.type, it.meaning]);
  // අකාරාදි පිළිවෙළ: script.js හි prefix සෙවුමට සමාන key (word.toLowerCase()), JS string අනුපිළිවෙළ
  const keys = items.map(it => lc(it.word));
  const order = items.map((_, i) => i).sort((x, y) => (keys[x] < keys[y] ? -1 : keys[x] > keys[y] ? 1 : x - y));
  const core = { cols: ['id', 'word', 'type', 'meaning'], rows, order };
  writeFileSync(join(out, `${id}-core.json`), JSON.stringify(core));

  const info = { core: `data/${id}-core.json`, count: items.length };
  if (withDetails) {
    const size = Math.ceil(items.length / DETAIL_SHARDS);
    for (let s = 0; s < DETAIL_SHARDS; s++) {
      const part = items.slice(s * size, (s + 1) * size)
        .map(it => [it.wordDivision, it.properNoun, it.grammarDesc, it.etymology]);
      writeFileSync(join(out, `${id}-d-${s}.json`), JSON.stringify(part));
    }
    info.detailCols = ['wordDivision', 'properNoun', 'grammarDesc', 'etymology'];
    info.detailShards = DETAIL_SHARDS;
    info.detailSize = size;
    info.details = `data/${id}-d-{n}.json`;
  }
  console.log(`build-app-data: ${id} — ${items.length} entries`);
  return info;
}

function buildInflections(shared, root, out) {
  const text = readZipText(root, 'inflections.zip');
  if (text === null) { console.warn('build-app-data: inflections.zip not found — skipped'); return null; }
  const lines = text.split('\n');
  const byHead = Array.from({ length: INFL_SHARDS }, () => []);
  const forms = new Map();                              // රූපය -> මූල වචන (මුලින් හමු වූ පිළිවෙළට)
  let n = 0;
  for (let i = 1; i < lines.length; i++) {            // පළමු පේළිය ශීර්ෂයයි
    let line = lines[i];
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (!line) continue;
    const first = line.indexOf(',');
    const last = line.lastIndexOf(',');
    if (first <= 0 || last <= first) continue;
    const form = line.slice(0, first);
    const head = line.slice(last + 1);
    let hs = forms.get(form);
    if (!hs) { hs = []; forms.set(form, hs); }
    if (!hs.includes(head)) hs.push(head);
    byHead[shared.appDataShard(head, INFL_SHARDS)].push(line);
    n++;
  }
  for (let s = 0; s < INFL_SHARDS; s++) writeFileSync(join(out, `infl-h-${s}.csv`), byHead[s].join('\n'));
  // "රූපය<TAB>මූලවචනය|මූලවචනය" — රූපයක පේළි ඇත්තේ එම මූල වචනවල කොටස්වල (infl-h-*) ය
  writeFileSync(join(out, 'infl-forms.txt'), Array.from(forms, ([f, hs]) => f + '\t' + hs.join('|')).join('\n'));
  console.log(`build-app-data: inflections — ${n} rows, ${forms.size} forms`);
  return { forms: 'data/infl-forms.txt', shards: INFL_SHARDS, byHead: 'data/infl-h-{n}.csv' };
}

export function buildAppData(root, wwwDir) {
  const shared = loadShared(root);
  const out = join(wwwDir, 'data');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const manifest = { format: 1, dicts: {}, infl: null };
  const pali = buildDict(shared, root, out, 'pali', 'dictionary.zip', true);
  if (!pali) throw new Error('build-app-data: dictionary.zip is required');
  manifest.dicts.pali = pali;
  const sien = buildDict(shared, root, out, 'sien', 'sinhala_english.zip', false);
  if (sien) manifest.dicts.sien = sien;
  manifest.infl = buildInflections(shared, root, out);
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
  return manifest;
}

// node build-app-data.mjs [www-folder]
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolve(here, '..', '..');
  const www = process.argv[2] ? resolve(process.argv[2]) : resolve(here, '..', 'www');
  buildAppData(root, www);
}
