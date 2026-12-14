import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, '../src/data/bushuData.json');

/**
 * Normalizes non-romaji / Indonesian gloss entries in `reading` to standard
 * Japanese romaji (preferring kun'yomi or traditional Japanese bushu name,
 * falling back to on'yomi) and preserves the Indonesian gloss in `nameId`.
 */
const READING_NORMALIZATIONS = new Map([
  ['丨', { reading: 'tatebō', nameId: 'garis tegak' }],
  ['丶', { reading: 'ten', nameId: 'titik' }],
  ['冂', { reading: 'keigamae', nameId: 'kotak terbalik' }],
  ['亅', { reading: 'hanebō', nameId: 'kait' }],
  ['彐/⺕', { reading: 'keigashira', nameId: 'kepala babi' }],
  ['卜', { reading: 'boku', nameId: 'ramalan' }],
  ['マ', { reading: 'ma', nameId: 'katakana ma' }],
  ['巴', { reading: 'tomoe', nameId: 'silinder berekor' }],
  ['也', { reading: 'nari', nameId: 'partikel klasik' }],
  ['毋', { reading: 'nakare', nameId: 'jangan' }],
  ['啇', { reading: 'teki', nameId: 'dasar/batang' }],
  ['巛', { reading: 'magarigawa', nameId: 'sungai (bentuk lain)' }],
]);

/**
 * Converts casual/slang phrasing in Indonesian descriptions into concise,
 * neutral Indonesian without changing meaning.
 */
function normalizeDescription(desc) {
  let out = String(desc);
  out = out.replace(/\s+ya\s+guyss\b/gi, '');
  out = out.replace(/\bkanji\s+tsb\b/gi, 'kanji tersebut');
  out = out.replace(/\btsb\b/gi, 'tersebut');
  out = out.replace(/\bberkaitan\s+sma\b/gi, 'berkaitan dengan');
  out = out.replace(/\bberkaitan\s+sama\b/gi, 'berkaitan dengan');
  out = out.replace(/\bcuma\b/gi, 'hanya');
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([.,;!?])/g, '$1').trim();
  return out;
}

const raw = fs.readFileSync(DATA_PATH, 'utf8');
const items = JSON.parse(raw);

let readingsUpdated = 0;
let descriptionsUpdated = 0;

const normalized = items.map((item) => {
  const next = { ...item };

  const readingFix = READING_NORMALIZATIONS.get(item.id);
  if (readingFix) {
    if (next.reading !== readingFix.reading || next.nameId !== readingFix.nameId) {
      next.reading = readingFix.reading;
      next.nameId = readingFix.nameId;
      readingsUpdated += 1;
    }
  }

  const nextDesc = normalizeDescription(item.description);
  if (nextDesc !== item.description) {
    next.description = nextDesc;
    descriptionsUpdated += 1;
  }

  // Keep consistent property ordering when nameId is present
  if (next.nameId !== undefined) {
    return {
      id: next.id,
      rank: next.rank,
      displayNo: next.displayNo,
      tierKey: next.tierKey,
      tierLabel: next.tierLabel,
      isHot: next.isHot,
      radical: next.radical,
      reading: next.reading,
      nameId: next.nameId,
      description: next.description,
      examples: next.examples,
      totalCount: next.totalCount,
    };
  }

  return next;
});

const output = JSON.stringify(normalized);
if (output !== raw) {
  fs.writeFileSync(DATA_PATH, output, 'utf8');
}

console.log(
  `Normalized bushuData.json (${normalized.length} items): ${readingsUpdated} reading/nameId updates, ${descriptionsUpdated} description updates.`,
);
