// Word Frequency Sprint — top-10 most frequent lowercase ASCII words.
//
// Strategy (single pass over the raw bytes, no regex, no string per token):
//   * Scan the input Buffer byte by byte. A word is a maximal run of
//     'a'..'z'; every other byte (space, tab, LF, CR) is a separator.
//   * Words of 1-2 letters (only 702 exist) are counted in a direct
//     Int32Array indexed by their letters — no hashing at all.
//   * Words of 3-10 letters are encoded exactly into one JS number:
//     code starts at 1 and each letter appends a base-27 digit (1..26),
//     so code < 27^11 < 2^53 and distinct words never share a code.
//     Identity is that exact code, never a hash.
//   * Words longer than 10 letters live in the same open-addressing
//     table, but a hit is accepted only after comparing the full word
//     byte for byte (native Buffer.compare for long words), so crafted
//     hash collisions — and families sharing a 2,999-letter prefix —
//     are counted correctly. The 32-bit rolling hash only picks a slot.
//   * Counts are Int32 (the tests pass 65,535), entry data lives in
//     parallel typed arrays, and the answer is selected by scanning the
//     distinct entries once while keeping a sorted top-10 — no full sort.
//   * Ordering: count descending, then word ascending byte by byte,
//     a word that is a prefix of another coming first.

const fs = require('node:fs');

// The one input file in /input is <id>.in; the answer goes to /output/<id>.out.
const inputName = fs.readdirSync('/input').find((name) => name.endsWith('.in'));
const buf = fs.readFileSync('/input/' + inputName);
const n = buf.length;

// Open-addressing table: slot -> entry index + 1 (0 = empty).
// Sized from the input so the load factor stays low; doubled if needed.
let tableCap = 1024;
while (tableCap < n / 4 && tableCap < 1048576) tableCap *= 2;
let table = new Int32Array(tableCap);
let tableMask = tableCap - 1;

// Distinct-word entries in parallel arrays. Room for the 702 direct
// short words is reserved so they can be appended before selection.
let entryCap = 1024;
while (entryCap < n / 16 && entryCap < 131072) entryCap *= 2;
entryCap += 702;
let starts = new Int32Array(entryCap); // offset of first occurrence in buf
let lens = new Int32Array(entryCap);
let counts = new Int32Array(entryCap);
let codes = new Float64Array(entryCap); // exact code for len <= 10, else -1
let hashes = new Int32Array(entryCap); // slot hash, for rehashing
let distinct = 0;

// Direct counters for 1- and 2-letter words:
// index 0..25 = 'a'..'z', index 26..701 = 'aa'..'zz'.
const directCounts = new Int32Array(702);
const directStarts = new Int32Array(702);

function growEntries() {
  const grow = (old, Type) => {
    const next = new Type(old.length * 2);
    next.set(old);
    return next;
  };
  starts = grow(starts, Int32Array);
  lens = grow(lens, Int32Array);
  counts = grow(counts, Int32Array);
  codes = grow(codes, Float64Array);
  hashes = grow(hashes, Int32Array);
}

function growTable() {
  tableCap *= 2;
  tableMask = tableCap - 1;
  const next = new Int32Array(tableCap);
  for (let d = 0; d < distinct; d++) {
    const h = hashes[d];
    let slot = ((h ^ (h >>> 16)) >>> 0) & tableMask;
    while (next[slot] !== 0) slot = (slot + 1) & tableMask;
    next[slot] = d + 1;
  }
  table = next;
}

// Full byte-for-byte equality of buf[start..start+len) with an entry.
function sameWord(start, len, entry) {
  const other = starts[entry];
  if (len > 32) {
    // Native memcmp: long repeated words verify at C speed.
    return buf.compare(buf, start, start + len, other, other + len) === 0;
  }
  for (let k = 0; k < len; k++) {
    if (buf[other + k] !== buf[start + k]) return false;
  }
  return true;
}

let i = 0;
while (i < n) {
  let c = buf[i];
  // (c - 97) >>> 0 > 25 is the one-comparison form of "not in a..z":
  // bytes below 'a' wrap to huge unsigned values.
  if ((c - 97) >>> 0 > 25) {
    i++;
    continue;
  }
  const start = i;
  let code = 1;
  let len = 0;
  let h = 0;
  while (i < n) {
    c = buf[i];
    if ((c - 97) >>> 0 > 25) break;
    if (len < 10) code = code * 27 + (c - 96);
    h = (Math.imul(h, 31) + c) | 0;
    len++;
    i++;
  }

  if (len <= 2) {
    const idx =
      len === 1
        ? buf[start] - 97
        : 26 + (buf[start] - 97) * 26 + (buf[start + 1] - 97);
    if (directCounts[idx] === 0) directStarts[idx] = start;
    directCounts[idx]++;
    continue;
  }

  const short = len <= 10;
  let slot = ((h ^ (h >>> 16)) >>> 0) & tableMask;
  for (;;) {
    const occupant = table[slot];
    if (occupant === 0) {
      if (distinct + 702 >= starts.length) growEntries();
      starts[distinct] = start;
      lens[distinct] = len;
      counts[distinct] = 1;
      codes[distinct] = short ? code : -1;
      hashes[distinct] = h;
      table[slot] = distinct + 1;
      distinct++;
      if (distinct * 2 > tableCap) growTable();
      break;
    }
    const entry = occupant - 1;
    const hit = short
      ? codes[entry] === code
      : lens[entry] === len && hashes[entry] === h && sameWord(start, len, entry);
    if (hit) {
      counts[entry]++;
      break;
    }
    slot = (slot + 1) & tableMask;
  }
}

// Append the direct short words as ordinary entries for selection.
for (let idx = 0; idx < 702; idx++) {
  if (directCounts[idx] === 0) continue;
  starts[distinct] = directStarts[idx];
  lens[distinct] = idx < 26 ? 1 : 2;
  counts[distinct] = directCounts[idx];
  distinct++;
}

// Lexicographic byte comparison of two entries; prefix word first.
function lexCompare(a, b) {
  const lenA = lens[a];
  const lenB = lens[b];
  const shared = lenA < lenB ? lenA : lenB;
  if (shared > 32) {
    const order = buf.compare(
      buf,
      starts[b],
      starts[b] + shared,
      starts[a],
      starts[a] + shared
    );
    if (order !== 0) return order;
  } else {
    for (let k = 0; k < shared; k++) {
      const diff = buf[starts[a] + k] - buf[starts[b] + k];
      if (diff !== 0) return diff;
    }
  }
  return lenA - lenB;
}

// One pass over the distinct entries, keeping the best ten sorted.
// An entry enters only if it beats the current tenth on count, or
// ties it and comes first lexicographically.
const top = [];
for (let d = 0; d < distinct; d++) {
  const count = counts[d];
  if (top.length === 10) {
    const tenth = top[9];
    if (count < counts[tenth]) continue;
    if (count === counts[tenth] && lexCompare(d, tenth) >= 0) continue;
  }
  let pos = top.length < 10 ? top.length : 9;
  while (pos > 0) {
    const prev = top[pos - 1];
    if (counts[prev] < count || (counts[prev] === count && lexCompare(prev, d) > 0)) {
      top[pos] = prev;
      pos--;
    } else {
      break;
    }
  }
  top[pos] = d;
  if (top.length > 10) top.length = 10;
}

const lines = top.map(
  (d) => buf.toString('latin1', starts[d], starts[d] + lens[d]) + ' ' + counts[d]
);
fs.writeFileSync(
  '/output/' + inputName.slice(0, -3) + '.out',
  lines.length === 0 ? '' : lines.join('\n') + '\n'
);
