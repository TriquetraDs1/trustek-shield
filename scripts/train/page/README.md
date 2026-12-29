# Page wording model

Learns how scam pages are worded, from their title and visible text. Website check uses it as one signal
(`page-wording`); the code that runs it is `supabase/functions/_shared/scan/page-model.ts`.

## Data

The pages aren't stored in this repo. Download them into a folder outside it:

| File | Source | Terms |
| --- | --- | --- |
| `scam/*.parquet` | [Phishing & Malware Website Snapshots](https://huggingface.co/datasets/nyuuzyou/phishing-snapshots), mid-2024. The model in the repo used files 00, 02, 04, 06, 09, 11, 14, 16, 19, 21 and 24 of 28 | CC0 1.0 |
| `webs.json` | [ealvaradob/phishing-dataset](https://huggingface.co/datasets/ealvaradob/phishing-dataset), pages from about 2021. Its real pages train the model. Its scam pages came partly from OpenPhish and PhishTank, so they only test it | Apache 2.0 |
| `real/world-*.jsonl` | Popular home pages from every country, from Chrome's list of the million most visited sites, read by `real-pages.ts world`. Gambling sites are left out, and one host in five is kept for `scripts/eval/real-sites.ts` | Read for training only, not stored |
| `real/india.jsonl` | Home pages of Indian sites found by the India scan, read by `real-pages.ts`. Betting sites, and sites the scan flagged for something firmer than a guess, are left out. One host in five is kept for `scripts/eval/whole-check.ts` and never trained on | Read for training only, not stored |

## Train

```sh
pip install numpy pandas pyarrow scipy scikit-learn
python scripts/train/page/train.py <data folder> supabase/functions/_shared/scan/page-weights.ts
```

It takes about three minutes. Then run `npm test`. The "Train page wording model" workflow does all of this,
then measures the whole Website check with the new model.

## Results (28 December 2026)

Every page was scored by a model that never saw it, and copies made with one phishing kit stay on the same side of the split.

| Cut-off | Scam pages, unseen kits | Older collection, never trained on | Real pages flagged | Real pages worldwide flagged |
| --- | --- | --- | --- | --- |
| Strong ("Suspicious" on its own) | 70% | 27% | 0.2% | 0.2% |
| Mild (needs another sign too) | 78% | 40% | 0.8% | 1.0% |

Until then the real pages were nearly all in English, so the model took other languages for scams: it said something
about 22% of popular sites worldwide (497 of 2,264). Now it is 1.3% (27 of 2,133, other sites). Each kind of real page
now has to stay under the limit by itself. The price is the older collection, where it caught 32% and 51% before.

### The first model (23 December 2026)

What the page checks caught between them before the Indian pages were added, on pages with no address, domain age or blocklist to help:

| | Before | With this model |
| --- | --- | --- |
| Scam pages, unseen kits (678) | 15.6% | 73.9% |
| Older collection (2,457) | 19.9% | 44.5% |
| Real pages flagged (1,611) | 3.4% | 3.7% |

The whole Website check, before this model and the false-alarm fixes that came with it and after, on the same links
and pages on 23 December 2026 (`scripts/eval/compare-versions.ts`). No Google lists or known-scam list were used:

| | Before | After |
| --- | --- | --- |
| OpenPhish links still online (98) | 70.4% | 76.5% |
| Random real Indian sites flagged (1,440) | 1.8% | 0.8% |
| Indian government and bank sites flagged (268) | 0.4% | 0.0% |

## Transformers models tried

At the cut-off where 1% of real pages are flagged, on an earlier and smaller training set:

| Model | Unseen kits | Older collection |
| --- | --- | --- |
| This word model | 77% | 43% |
| BERT-tiny, fine-tuned on the same pages | 75% | 26% |
| [bert-small-phishing](https://huggingface.co/onnx-community/bert-small-phishing-ONNX), as downloaded | 2% | 4% |

The downloaded model was made for messages. At its own cut-off it flags 44% of real web pages. The word model also adds under 90 KB and runs in well under a millisecond.

## Limits

- A copy of a sign-in page reads just like the real one. Brands' own domains are skipped, and on any domain more than two years old the signal counts for almost nothing.
- Pages with fewer than 20 words aren't judged.
- The scam collections have few Indian pages, so Indian scams are caught mostly by the other checks.
- It reads the HTML as sent, so pages that build their text with scripts may show too little to judge.
