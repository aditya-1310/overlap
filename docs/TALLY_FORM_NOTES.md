# Ready-to-Paste Note for Tally Form ("Your database and founder-email approach")

**Database size & sourcing:**
82 curated Indian startups (71 active Y Combinator India startups filtered from the open `yc-oss/api` dataset via a 100-point engineering-fit rubric + 11 independent product-led Indian startups including Sarvam AI, Composio, Sprinto, Atlan, Smallcase, Pixxel, Rocketlane, SuperOps, Ultrahuman, Juspay, and Scrut Automation) and 161 founders (103 enriched with verified education and/or prior company history). Every background fact carries a public source URL (YC company pages permitted by `robots.txt`, company team pages, Wikipedia, Forbes India, Inc42); zero LinkedIn scraping was used.

**Founder-email finding & verification:**
1. Normalise founder names and generate 7 ranked Indian-startup address patterns (`first@`, `first.last@`, `firstlast@`, `flast@`, `firstl@`, `f.last@`, `last@`).
2. Resolve DNS MX records and fingerprint the mail provider (Google Workspace, Microsoft 365, Zoho).
3. Run a zero-`DATA` SMTP `RCPT TO` catch-all test (`zz-overlap-check-<rand>@domain`) over port 25 before probing candidate patterns (`QUIT` immediately after `RCPT TO`, so no email is ever sent).
4. Tested live on a 30-founder sample across 30 distinct Indian startup domains (`data/verification-sample.csv`): 8 `verified` (`26.7%`, e.g., `vivek@sarvam.ai`, `amit@weekday.works`, `deepti@kodo.com`; `first@domain` won 8/8), 20 `risky` catch-all (`66.7%`, mostly Google Workspace startups accepting wildcard mail), and 2 `invalid` (`6.7%`).
5. **Cost per 1,000 founders:** $0–$5 self-hosted (local port 25 or a port-25-enabled VPS using our prober / MIT-licensed Reacher), vs $8–$25 on paid APIs (NeverBounce $8, Hunter $11, ZeroBounce ~$12.90, Apollo $15–$25), or ~$5.30 using a hybrid cascade (free SMTP probe first, paid lookup only on the ~67% catch-all domains).
