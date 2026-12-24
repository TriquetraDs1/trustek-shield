# Scam message examples

Message check compares a pasted message with these, so a reworded copy of a known scam is recognised
even when no rule covers it. They are loaded into the `scam_messages` table by `scripts/agent/examples.ts`.

| File | What it is |
| --- | --- |
| `reported.tsv` | Real texts that people reported in public, 2017 to 2023. |
| `written.tsv` | Made up for this project, by mixing phrases modelled on public warnings. Nobody received these. |

- **Only `reported.tsv` is evidence.** A match with a written example is shown as a weaker warning, and written
  examples must never be counted when measuring accuracy.
- The reported texts were sorted into types by keyword, not read one by one, so a few may be in the wrong type.
  Texts that were clearly a company's own notice were removed.
- The dataset's authors replaced links, phone numbers, names and dates with tags such as `<URL>`; the few left were replaced here.
- The text column is the last one. Never add a message someone sent to Trustek without asking them, and never a real person's details.

Reported texts: Sharad Agarwal, Antonis Papasavva, Guillermo Suarez-Tangil and Marie Vasek, "Fishing for Smishing", IMC 2025,
https://doi.org/10.1145/3730567.3764431, from https://github.com/reportsmishing/Smishing-Dataset-IMC25,
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: chosen for India, sorted into types, tags tidied.
