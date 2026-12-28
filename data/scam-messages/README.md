# Scam message examples

Message check compares a pasted message with these, so a reworded copy of a known scam is recognised
even when no rule covers it. They are loaded into the `scam_messages` table by `scripts/agent/examples.ts`.

| File | What it is |
| --- | --- |
| `reported.tsv` | Real texts that people received, 2017 to 2026. |
| `written.tsv` | Made up for this project, by mixing phrases modelled on public warnings. Nobody received these. |

- **Only `reported.tsv` is evidence.** A match with a written example is shown as a weaker warning, and written
  examples must never be counted when measuring accuracy.
- The reported texts were sorted into types by keyword, not read one by one, so a few may be in the wrong type.
  Texts that were clearly a company's own notice were removed.
- The batch column says where a reported text came from. `abroad` marks job scams sent to people outside India: the same
  "part-time job, daily salary" texts arrive here with rupees in them. The 200 added on 28 December 2026 were read one by one:
  `dataset-2` and `indian-sms` come from the two collections below, `fact-check` are quoted in fact-checks by
  [Fact Crescendo](https://hindi.factcrescendo.com), [CyberPeace](https://www.cyberpeace.org) and [Newschecker](https://newschecker.in)
  (some only in part), and `forwarded` is one the project's owner received and gave for this.
- Loan texts are only here if they threaten the borrower, use a government scheme's name, or approve a loan without naming a
  known lender. Offers from known lenders were left out, even pushy ones.
- The dataset's authors replaced links, phone numbers, names and dates with tags such as `<URL>`; the few left were replaced here.
- The text column is the last one. Never add a message someone sent to Trustek without asking them, and never a real person's details.

Reported texts: Sharad Agarwal, Antonis Papasavva, Guillermo Suarez-Tangil and Marie Vasek, "Fishing for Smishing", IMC 2025,
https://doi.org/10.1145/3730567.3764431, from https://github.com/reportsmishing/Smishing-Dataset-IMC25,
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: chosen for India, sorted into types, tags tidied.

`dataset-2`: the same IMC 2025 reports, as collected in https://huggingface.co/datasets/rasheq/scam-shield-sms (CC BY 4.0). Only its real
texts were used, not its translated or written ones. `indian-sms`: the real texts at the start of
https://huggingface.co/datasets/carnageiron/scam-ham-india (Apache 2.0); the rest of that file is made up. Changes: the same as above, and
people's names were replaced with `<PERSON>`.
