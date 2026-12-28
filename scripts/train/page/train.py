"""Train the "worded like a scam page" model for Website check. See README.md in this folder.

    python scripts/train/page/train.py <data folder> supabase/functions/_shared/scan/page-weights.ts

The text handling below is repeated in supabase/functions/_shared/scan/page-model.ts: change both together.
"""
import base64, glob, hashlib, html as entities, json, os, re, sys, unicodedata
from datetime import date
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
from scipy.sparse import csr_matrix
from sklearn.linear_model import SGDClassifier

folder, out = sys.argv[1], sys.argv[2]
BITS, TITLE_WORDS, TEXT_WORDS, MIN_WORDS = 16, 30, 300, 20
# Share of real pages allowed past each cut-off. Short pages give less to go on and score less
# reliably, so they get cut-offs of their own.
SHORT_WORDS = 60
SHARES = {"short": {"strong": 0.005, "mild": 0.01}, "long": {"strong": 0.0025, "mild": 0.01}}

# Pages that say nothing about the site: errors, parked domains, bot checks, server defaults.
EMPTY = re.compile(r"^(welcome to nginx|apache|iis windows|index of|forbidden|just a moment|error|40\d|50\d|not found|default web|plesk|supershell|attention required|suspected phishing|web app - unavailable|account suspended|site not found|warnung|уведомление)|trial period|domain.*(for sale|parked)")


def visible(page):
    for tag in ("script", "style", "noscript"):
        page = re.sub(rf"<{tag}[\s\S]*?</{tag}>", " ", page, flags=re.I)
    return re.sub(r"\s+", " ", entities.unescape(re.sub(r"<[^>]+>", " ", page))).strip()[:6000]


def title_of(page):
    found = re.search(r"<title[^>]*>([\s\S]*?)</title>", page, re.I)
    return re.sub(r"\s+", " ", entities.unescape(found[1])).strip() if found else ""


def words(text, limit):
    text = re.sub("[\u0300-\u036f]", "", unicodedata.normalize("NFKD", text)).lower()
    return ["0" if re.fullmatch("[0-9]+", w) else w for w in re.findall(r"[a-z0-9]+|[^\W_a-z0-9]+", text)[:limit]]


def fnv(text):
    h = 0x811C9DC5
    for unit in np.frombuffer(text.encode("utf-16-le"), dtype=np.uint16).tolist():  # Same units as charCodeAt
        h = ((h ^ unit) * 0x01000193) & 0xFFFFFFFF
    return h & (2**BITS - 1)


cache = {}


def features(title, text):
    t, b = words(title, TITLE_WORDS), words(text, TEXT_WORDS)
    on = set()
    for piece in ["t:" + w for w in t] + b + [f"{x} {y}" for x, y in zip(b, b[1:])]:
        if piece not in cache:
            cache[piece] = fnv(piece)
        on.add(cache[piece])
    return on


rows = []
for path in sorted(glob.glob(os.path.join(folder, "scam", "*.parquet"))):
    # In small batches: the saved pages are far bigger than the text kept from them.
    for batch in pq.ParquetFile(path).iter_batches(batch_size=200, columns=["html", "http_status"]):
        for page, status in zip(batch["html"].to_pylist(), batch["http_status"].to_pylist()):
            if isinstance(page, str) and status == 200:
                rows.append(("scam", 1, title_of(page), visible(page)))
for r in json.load(open(os.path.join(folder, "webs.json"))):
    rows.append(("real", 0, title_of(r["text"]), visible(r["text"])) if int(r["label"]) == 0 else ("other", 1, title_of(r["text"]), visible(r["text"])))
for path in sorted(glob.glob(os.path.join(folder, "real", "*.jsonl"))):  # Written by real-pages.ts
    with open(path, encoding="utf-8") as lines:
        rows += [(re.split("[-.]", os.path.basename(path))[0], 0, r["title"], r["text"]) for r in map(json.loads, lines)]
data = pd.DataFrame(rows, columns=["source", "y", "title", "text"])
data = data[~data.title.str.lower().str.contains(EMPTY.pattern.replace("(", "(?:"), regex=True)]
start = [words(t, SHORT_WORDS) for t in data.text]
data["key"] = [" ".join(w[:40]) for w in start]
data["short"] = [len(w) < SHORT_WORDS for w in start]
# Copies made with one phishing kit start with the same words. They stay on one side of every split.
data["fold"] = [hashlib.md5(" ".join(w[:6]).encode()).digest()[0] % 5 for w in start]
data = data[[len(w) >= MIN_WORDS for w in start]].drop_duplicates("key").reset_index(drop=True)

hits = [sorted(features(a, b)) for a, b in zip(data.title, data.text)]
sizes = np.array([max(1, len(h)) for h in hits])
X = csr_matrix((np.repeat(1 / np.sqrt(sizes), [len(h) for h in hits]), np.concatenate(hits).astype(np.int32), np.cumsum([0] + [len(h) for h in hits])), shape=(len(hits), 2**BITS))
y, fold, source = data.y.values, data.fold.values, data.source.values
usable = source != "other"  # The second scam collection is only for testing.


def fit(mask):
    clf = SGDClassifier(loss="log_loss", alpha=3e-6, max_iter=20, tol=None, average=True, class_weight="balanced", random_state=7).fit(X[mask], y[mask])
    w = clf.coef_[0]
    scale = np.quantile(np.abs(w[w != 0]), 0.999) / 127
    q = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
    return q, scale, float(clf.intercept_[0]), X @ (q * scale) + clf.intercept_[0]


# Score every page with a model that never saw it, then pick cut-offs from the real pages' scores.
held, others = np.zeros(len(data)), []
for k in range(5):
    *_, s = fit(usable & (fold != k))
    held[fold == k] = s[fold == k]
    others.append(s[source == "other"])
other = np.mean(others, axis=0)
short, real = data.short.values, y == 0
# Every kind of real page must stay under the share by itself. Taken together, the many English pages hid that
# one page in five in other languages was over it.
kinds = [source == kind for kind in ("real", "india", "world")]


def cut_for(size, share):
    groups = [real & kind & (short == (size == "short")) for kind in kinds]
    return max(float(np.quantile(held[g], 1 - share)) for g in groups if g.sum() >= 300)


cuts = {size: {name: cut_for(size, share) for name, share in shares.items()} for size, shares in SHARES.items()}
q, scale, bias, s = fit(usable)
report = {}
for name in ("strong", "mild"):
    cut = np.where(short, cuts["short"][name], cuts["long"][name])
    report[name] = {"scam pages, kits not seen in training": round(float((held >= cut)[source == "scam"].mean()), 3),
                    "second collection, never trained on": round(float((other >= cut[source == "other"]).mean()), 3),
                    "real pages": round(float((held >= cut)[real].mean()), 4), "real Indian pages": round(float((held >= cut)[source == "india"].mean()), 4) if (source == "india").any() else None, "real pages worldwide": round(float((held >= cut)[source == "world"].mean()), 4) if (source == "world").any() else None, "real short pages": round(float((held >= cut)[real & short].mean()), 4)}
print(json.dumps({"pages": data.groupby("source").size().to_dict(), **report}, indent=1))
held[source == "other"] = other
data.assign(held=held).drop(columns="key").to_parquet(os.path.join(folder, "scored.parquet"))  # To look at mistakes

model = {"version": "page-" + date.today().isoformat(), "bits": BITS, "bias": round(bias, 5), "scale": float(f"{scale:.6g}"), "cuts": {size: {k: round(v, 3) for k, v in c.items()} for size, c in cuts.items()},
         "trainedOn": {"scam": int((source == "scam").sum()), "real": int(real.sum())}, "weights": base64.b64encode(q.tobytes()).decode()}
with open(out, "w", newline="\n") as f:
    f.write("// Generated by scripts/train/page/train.py. Don't edit by hand.\nimport type { PageModel } from \"./page-model.ts\";\n\n")
    f.write("export const PAGE_MODEL: PageModel = " + json.dumps(model, indent=2) + ";\n")
if os.environ.get("PARITY"):
    pick = np.random.default_rng(1).choice(len(data), 300, replace=False)
    json.dump([[data.title[i], data.text[i], round(float(s[i]), 4)] for i in pick], open(os.environ["PARITY"], "w"))
