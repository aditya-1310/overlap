# Ready-to-Paste Note for Tally Form ("Your database and founder-email approach")

**Database size & sourcing:**
81 Indian startups and 159 founders. 70 are active Y Combinator India companies, filtered from the open `yc-oss/api` dataset with a 100-point "would I want to work there" rubric (stage, hiring, team size, sector, batch). The other 11 are independent Indian product startups: Sarvam AI, Composio, Sprinto, Atlan, Smallcase, Pixxel, Rocketlane, SuperOps, Ultrahuman, Juspay and Scrut Automation. 100 founders have a sourced school or past employer. Every fact carries its public URL: mostly YC company pages (allowed by `robots.txt`), plus company pages, Wikipedia, Forbes India and Inc42. No LinkedIn pages were fetched; about 26 facts come from profile aggregators that may draw on LinkedIn, flagged as the weakest sources.

**Founder-email finding & verification:**
1. Normalise founder names and generate 7 ranked address patterns (`first@`, `first.last@`, `firstlast@`, `flast@`, `firstl@`, `f.last@`, `last@`).
2. Resolve DNS MX records and fingerprint the mail provider (Google Workspace, Microsoft 365, Zoho).
3. Over port 25, run `RCPT TO` for a random address first (catch-all test), then for each pattern. `DATA` is never sent, so no email is delivered. Only a mailbox rejection (`5.1.x` or "user unknown") counts as a "no"; policy blocks and `4xx` replies count as unknown.
4. Live run on 30 founders across 30 domains (`data/verification-sample.csv`): 8 verified (all 8 were `first@domain`, e.g. `vivek@sarvam.ai`, `amit@weekday.works`), 20 catch-all (best guess, labelled as such in the app) and 2 with no pattern accepted.
5. **Cost per 1,000 founders:** $0 to $5 self-hosted (our prober from a connection with port 25 open, or a port-25 VPS). Paid APIs run $8 to $25 (NeverBounce $8, Hunter $11, ZeroBounce about $12.90, Apollo $15 to $25). The recommended hybrid runs the free probe on everyone and buys a Hunter pattern lookup only for the roughly 67% on catch-all domains: about 670 × $0.011 ≈ $7.40 per 1,000.
