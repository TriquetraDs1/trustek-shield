# Page wording model

Learns how scam pages are worded, from their title and visible text. Website check uses it as one signal
(`page-wording`); the code that runs it is `supabase/functions/_shared/scan/page-model.ts`.

## Data

The pages aren't stored in this repo. Download them into a folder outside it:

| File | Source | Terms |
| --- | --- | --- |
| `scam/*.parquet` | [Phishing & Malware Website Snapshots](https://huggingface.co/datasets/nyuuzyou/phishing-snapshots), mid-2024. The model in the repo used files 00, 02, 04, 06, 09, 11, 14, 16, 19, 21 and 24 of 28 | CC0 1.0 |
| `webs.json` | [ealvaradob/phishing-dataset](https://huggingface.co/datasets/ealvaradob/phishing-dataset), pages from about 2021. Its real pages train the model. Its scam pages came partly from OpenPhish and PhishTank, so they only test it | Apache 2.0 |

## Train

```sh
pip install numpy pandas pyarrow scipy scikit-learn
python scripts/train/page/train.py <data folder> supabase/functions/_shared/scan/page-weights.ts
```

It takes about three minutes. Then run `npm test`.

## Results (December 2026)

Every page was scored by a model that never saw it, and copies made with one phishing kit stay on the same side of the split.

| Cut-off | Scam pages, unseen kits | Older collection, never trained on | Real pages flagged |
| --- | --- | --- | --- |
| Strong ("Suspicious" on its own) | 72% | 31% | 0.3% |
| Mild (needs another sign too) | 80% | 46% | 1.0% |

What the page checks catch between them, on pages with no address, domain age or blocklist to help:

| | Before | With this model |
| --- | --- | --- |
| Scam pages, unseen kits (678) | 15.6% | 73.9% |
| Older collection (2,457) | 19.9% | 44.5% |
| Real pages flagged (1,611) | 3.4% | 3.7% |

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
- Neither collection has many Indian pages. Real Indian sites would make it better.
- It reads the HTML as sent, so pages that build their text with scripts may show too little to judge.
