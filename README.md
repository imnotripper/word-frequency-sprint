[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/imnotripper/word-frequency-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/imnotripper/word-frequency-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

# Word Frequency Sprint

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read the one file in `/input`, write the ten most frequent lowercase
ASCII words to `/output` as `<word> <count>` lines, count descending,
ties in ascending lexicographic (byte) order. Least CPU wins.

## How it works

`main.ts` (Node 22, standard library only) makes a single pass over the
raw input bytes — no regex, no string allocated per token:

- **1–2 letter words** (only 702 exist) are counted in a direct
  `Int32Array` indexed by their letters.
- **3–10 letter words** are encoded exactly into one JS number
  (base-27 digits with a leading sentinel, always below 2^53), so
  identity is an exact integer comparison in a custom open-addressing
  hash table — never a hash value.
- **Longer words** use the same table, but a hit is accepted only after
  a full byte-for-byte comparison (native `Buffer.compare` past 32
  letters), so crafted hash collisions and 3,000-letter words sharing a
  2,999-letter prefix are counted correctly.
- Counts are `Int32` (tests pass 65,535); distinct entries live in
  parallel typed arrays; the answer is picked by one scan keeping a
  sorted top-10, with no full sort of the vocabulary.

## Performance

Measured on the kit's 1.37 MB practice test (209,644 words, 20,001
distinct): about 10–12 ms of in-process CPU on a shared VM, versus the
reference program's stated 0.036 s on a fast laptop; end-to-end wall
time including Node start was ~0.16 s against the 1.5 s per-test cap.
Synthetic stress shapes matching the hidden-test descriptions (88k
distinct words; 4.7 MB of long shared-prefix words) ran in roughly
6 ms and 19 ms in-process respectively. A regex-split + `Map` + sort
baseline was 3–4× slower on the same inputs.

## Correctness

Verified against a naive Map-and-sort reference on randomized corpora
covering ties at the 10th place, prefix words (`ab` < `aba` < `abb`),
mixed whitespace (spaces, tabs, LF, CR, CRLF, runs, leading/trailing),
fewer than ten distinct words, empty input, counts past 65,535,
`constructor`, long shared-prefix words, and large synthetic inputs —
plus all four public examples from the kit, byte for byte.
