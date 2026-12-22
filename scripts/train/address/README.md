# Address model

Learns what scam addresses look like from the site's name alone. The scanner uses it as one signal
(`address-pattern`); the code that runs it is `supabase/functions/_shared/scan/address-model.ts`.

## Data

The lists aren't stored in this repo. Download fresh copies into a folder outside it:

| Folder | Source | Terms |
| --- | --- | --- |
| `scam/` | [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database): active domains, active and inactive links | MIT |
| `real/` | [Chrome top million](https://github.com/zakird/crux-top-lists) (unzip the `.gz`) | Built from Google's CrUX data; check its terms before commercial use |
| `real/` | [Tranco top million](https://tranco-list.eu) | Check its sources' terms before commercial use |
| `real/` | [Cisco Umbrella top million](https://s3-us-west-1.amazonaws.com/umbrella-static/index.html) (unzip it) | Check Cisco's terms before commercial use |
| `held/` | Addresses you test on, such as today's OpenPhish feed | Never trained on |

## Train

```sh
npx tsx scripts/train/address/prepare.ts <data folder> rows.tsv
pip install numpy scipy scikit-learn
python scripts/train/address/train.py rows.tsv supabase/functions/_shared/scan/address-weights.ts
```

It takes about a minute and needs several GB of memory. Then run `npm test`.

## Limits

- It can't be certain from a name, so a strong match only makes a site "Suspicious", never "Dangerous".
- Cut-offs: about 1 in 500 real sites on their own domain, and 1 in 250 on free hosting, count as a strong match.
- On a domain that is more than two years old it adds almost nothing.
- The real-site lists cover popular sites. Small new businesses are the likeliest to be wrongly flagged.
