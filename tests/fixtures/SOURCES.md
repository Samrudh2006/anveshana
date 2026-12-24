# Where these messages came from

Every fixture is an unmodified real message. None was written for the test.

| File | Source | URL | Fetched | What it exercises |
| --- | --- | --- | --- | --- |
| `easy_ham_00254.eml` | SpamAssassin public corpus, `easy_ham/00254` | https://spamassassin.apache.org/old/publiccorpus/20030228_easy_ham.tar.bz2 | 2026-12-24 | nine-hop delivery path, no authentication headers, identity mismatch (list Return-Path) |
| `tomcat-2026-01-pass.eml` | Apache Pony Mail export, users@tomcat.apache.org, January 2026 | https://lists.apache.org/api/mbox.lua?list=users&domain=tomcat.apache.org&date=2026-01 | 2026-12-24 | two DKIM signatures, both pass (backblaze.com) |
| `tomcat-2026-01-fail.eml` | same export | same URL | 2026-12-24 | one DKIM pass and one DKIM fail on the same message, reason "message has been altered" (wellsfargo.com) |
| `tomcat-2026-01-none.eml` | same export | same URL | 2026-12-24 | DMARC `none` recorded by the receiving server, with a contradicting DKIM result in a second Authentication-Results header |

The January 2026 export was searched for messages carrying `Authentication-Results`; these three were chosen because they
cover a pass, a fail and a none verdict. Message bodies are kept as delivered; nothing was edited.
