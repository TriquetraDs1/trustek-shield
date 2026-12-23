# AI-written review model

Spots reviews worded the way AI writes them. Used by Review check through `supabase/functions/_shared/reviews/ai-text.ts`.

## Data (all CC BY 4.0)

- "Fake Reviews Dataset", Salminen et al. 2022, [OSF](https://osf.io/tyue9/): 20,000 human reviews and 20,000 written by GPT-2.
- "Modern AI-Generated Fake Review Detection", Flowerly, on Hugging Face: [DeepSeek](https://huggingface.co/datasets/Flowerly/modern-fake-reviews), [GLM](https://huggingface.co/datasets/Flowerly/modern-fake-reviews-glm) and [LFM](https://huggingface.co/datasets/Flowerly/modern-fake-reviews-lfm) versions, 20,000 AI reviews each.

The human reviews come from Amazon. Check Amazon's terms before relying on them commercially.

## Train

Name each `.parquet` file after its writer (`deepseek-train.parquet`, `gpt2.parquet`) and put them in one folder:

```sh
pip install numpy pandas pyarrow scipy scikit-learn
python scripts/train/reviews/train.py <folder> supabase/functions/_shared/reviews/ai-text-weights.ts
```

## Results (December 2026, held-out reviews of 12+ words)

| Written by | Caught | Caught when that AI was left out of training |
| --- | --- | --- |
| DeepSeek | 92% | 80% |
| GLM | 92% | 74% |
| LFM | 96% | 64% |
| GPT-2 | 70% | 1% |

Real reviews wrongly flagged: 1% of held-out Amazon reviews, 24 of 4,895 Yelp reviews and 0 of 1,981 Flipkart reviews (the last two were never used in training).

## Limits

- It doesn't find paid reviews that people wrote themselves. The copied-text, timing and star checks look for those.
- English only, and only reviews of 12 words or more.
- Some honest buyers use AI to tidy up their words, so a match never flags a review by itself.
