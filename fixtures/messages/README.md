# Messages for testing Message check

- `scams.tsv`: fake KYC, UPI refund, job, electricity or gas, and courier messages in English, Hinglish and Hindi.
- `genuine.tsv`: ordinary bank, bill, delivery, job and family messages that use the same words.
- `quoted.tsv`: scam messages as quoted by news outlets and warnings, with their source. Some are only part of the original.

Most in the first two files were written for this project, modelled on wording quoted in public warnings (PIB Fact Check, Kotak, PhonePe,
Business Today, The Quint and others). A few follow that wording closely. Phone numbers, UPI IDs and most links are made up.

The rules were tuned on all of these files, so a full score here only shows that nothing broke. It is **not** a measure of
accuracy. For that, use messages collected by someone else after the rules were written:

    npx tsx scripts/eval/message-eval.ts some-new-file --misses

Columns are tab-separated: scam type id (or `genuine`), language, text.
