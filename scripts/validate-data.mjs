import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, '../src/data/bushuData.json');

// Valid SVG path syntax: starts with M/m followed by valid path command letters and numeric coordinates.
const SVG_PATH_RE = /^[Mm][\d\s.,eE+\-MmLlHhVvCcSsQqTtAaZz]+$/;

const raw = fs.readFileSync(DATA_PATH, 'utf8');
const items = JSON.parse(raw);

const errors = [];
const shortDescriptionItems = [];
const readingNotes = [];
const readingOccurrences = new Map();

// Pattern for traditional positional/shape bushu names or multi-word phrases that are neither plain on'yomi nor plain kun'yomi
const BUSHU_NAME_OR_PHRASE_RE =
  /(\s|hen$|ben$|tsukuri$|zukuri$|dzukuri$|kanmuri$|gamae$|kamae$|dare$|tare$|nyō$|ashi$|gashira$|kashira$|bō$|bako$|buta$)/i;

if (!Array.isArray(items) || items.length === 0) {
  errors.push('Dataset must be a non-empty array.');
} else {
  const seenIds = new Set();
  const seenRanks = new Set();

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const label = `item[${i}] (${it?.displayNo ?? it?.id ?? 'unknown'})`;

    if (typeof it?.id !== 'string' || it.id.trim().length === 0) {
      errors.push(`${label}: missing or invalid id`);
    } else if (seenIds.has(it.id)) {
      errors.push(`${label}: duplicate id "${it.id}"`);
    } else {
      seenIds.add(it.id);
    }

    if (typeof it?.rank !== 'number' || !Number.isInteger(it.rank) || it.rank <= 0) {
      errors.push(`${label}: missing or invalid integer rank`);
    } else if (seenRanks.has(it.rank)) {
      errors.push(`${label}: duplicate rank ${it.rank}`);
    } else {
      seenRanks.add(it.rank);
    }

    if (typeof it?.reading !== 'string' || it.reading.trim().length === 0) {
      errors.push(`${label}: missing or empty reading`);
    } else {
      const normalizedReading = it.reading.trim();
      const entryLabel = `${it.displayNo ?? it.id} ${it.radical ?? ''} (${normalizedReading})`;
      const list = readingOccurrences.get(normalizedReading.toLowerCase()) ?? [];
      list.push(entryLabel);
      readingOccurrences.set(normalizedReading.toLowerCase(), list);

      if (BUSHU_NAME_OR_PHRASE_RE.test(normalizedReading) || it.nameId) {
        readingNotes.push(entryLabel);
      }
    }

    if (it?.nameId !== undefined && (typeof it.nameId !== 'string' || it.nameId.trim().length === 0)) {
      errors.push(`${label}: optional nameId must be a non-empty string`);
    }

    if (typeof it?.description === 'string' && it.description.trim().length < 12) {
      shortDescriptionItems.push(`${it.displayNo ?? it.id} ${it.radical ?? ''} ("${it.description.trim()}")`);
    }

    if (!Array.isArray(it?.examples) || it.examples.length === 0) {
      errors.push(`${label}: examples must be a non-empty array`);
      continue;
    }

    for (let eIdx = 0; eIdx < it.examples.length; eIdx++) {
      const ex = it.examples[eIdx];
      const exLabel = `${label} example[${eIdx}] ("${ex?.word ?? ''}")`;

      if (!Array.isArray(ex?.segments) || ex.segments.length === 0) {
        errors.push(`${exLabel}: segments must be a non-empty array`);
        continue;
      }

      const reconstructed = ex.segments
        .map((seg) => {
          if (seg?.t === 'k' && typeof seg.c === 'string') return seg.c;
          if (seg?.t === 'x' && typeof seg.v === 'string') return seg.v;
          return '';
        })
        .join('');

      if (reconstructed !== ex.word) {
        errors.push(`${exLabel}: word "${ex.word}" does not match segments "${reconstructed}"`);
      }

      for (let sIdx = 0; sIdx < ex.segments.length; sIdx++) {
        const seg = ex.segments[sIdx];
        if (seg?.t !== 'k') continue;

        if (!Array.isArray(seg.s) || seg.s.length === 0) {
          errors.push(`${exLabel} segment[${sIdx}] (${seg.c}): strokes array is empty`);
          continue;
        }

        let radicalStrokes = 0;
        for (let stIdx = 0; stIdx < seg.s.length; stIdx++) {
          const st = seg.s[stIdx];
          if (!Array.isArray(st) || st.length !== 2) {
            errors.push(`${exLabel} segment[${sIdx}] stroke[${stIdx}]: invalid tuple`);
            continue;
          }
          const [flag, d] = st;
          if (flag !== 0 && flag !== 1) {
            errors.push(`${exLabel} segment[${sIdx}] stroke[${stIdx}]: flag must be 0 or 1`);
          }
          if (flag === 1) radicalStrokes += 1;

          if (typeof d !== 'string' || d.trim().length === 0 || !SVG_PATH_RE.test(d.trim())) {
            errors.push(`${exLabel} segment[${sIdx}] stroke[${stIdx}]: invalid SVG path d "${d}"`);
          }
        }

        if (radicalStrokes < 1) {
          errors.push(`${exLabel} segment[${sIdx}] (${seg.c}): must have at least 1 radical stroke`);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`bushuData.json validation FAILED with ${errors.length} error(s):`);
  for (const err of errors.slice(0, 50)) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const duplicateReadings = Array.from(readingOccurrences.entries()).filter(([, list]) => list.length > 1);

if (readingNotes.length > 0 || duplicateReadings.length > 0) {
  console.warn(
    `WARN [reading]: ${readingNotes.length} item memakai nama posisi/bentuk bushu atau frasa (bukan murni on'yomi/kun'yomi):`,
  );
  console.warn(`  ${readingNotes.join(', ')}`);
  if (duplicateReadings.length > 0) {
    console.warn(
      `WARN [reading]: ${duplicateReadings.length} bacaan romaji muncul di lebih dari satu radikal (perlu rujukan bila ingin dibedakan):`,
    );
    for (const [reading, list] of duplicateReadings) {
      console.warn(`  - "${reading}": ${list.join(' | ')}`);
    }
  }
}

if (shortDescriptionItems.length > 0) {
  console.warn(
    `WARN [description]: ${shortDescriptionItems.length} item memiliki deskripsi < 12 karakter (dibiarkan apa adanya tanpa mengarang):`,
  );
  console.warn(`  ${shortDescriptionItems.join(', ')}`);
}

console.log(`bushuData.json validation passed (${items.length} items verified).`);
