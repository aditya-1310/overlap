# Overlap: Methodology Document (Proofr Founding Full-Stack Internship)

- **Live hosted tool**: [https://overlap-mauve-nine.vercel.app](https://overlap-mauve-nine.vercel.app)
- **GitHub repository**: [https://github.com/aditya-1310/overlap](https://github.com/aditya-1310/overlap)

## Approach

Cold outreach from candidates to startup founders fails for two predictable reasons. First, candidates blast generic templates to founders they share nothing with. Second, when candidates use AI tools to personalise at scale, models invent shared context, pad emails with clichés, and erode trust in the first sentence.

Mapped (`mpped.com`) solves the networking workflow well for investment banking candidates: parse a resume, rank targets by shared background (such as alumni ties), generate concise one-to-one drafts, and track follow-ups. Moving that workflow to Indian startups changes two constraints:

1. Startup founders read emails on their phones between product and customer fires. An email over 120 words, or one containing a single fabricated claim, gets archived immediately.
2. Early-stage startup domains do not behave like bulge-bracket bank directories. Founders use varied email patterns (`first@`, `first.last@`, `flast@`), and many Google Workspace startup domains run catch-all routing.

To turn the minimal brief into a concrete product, I built **Overlap**, a local-first outreach workbench centred on verifiable common ground:

1. **Add background and confirm facts**: The candidate uploads a PDF CV (parsed locally in the browser) or pastes resume text. Overlap extracts institutions, prior companies, skills, and interests, linking each chip to the exact CV line it came from. Nothing enters the ranking engine or email prompt until the candidate checks the box confirming it.
2. **Rank founders with plain-English reasons**: Overlap scores 161 founders across 82 curated Indian startups and explains every recommendation in up to three concrete reasons (for example, shared college, shared prior employer, or direct sector overlap).
3. **Inspect founder and startup context**: A dedicated profile view shows the founder's role, bio, sourced education and prior companies, startup rubric breakdown, and candidate email verification status.
4. **Draft with a live Source Receipt Ledger**: Every draft sits beside an audit panel that splits the email into sentences and attaches the source behind each factual claim (your CV line or the founder's public URL). If the model or the user introduces an unverified company, person, or metric, the ledger flags it immediately.
5. **Safe-mode send and outreach tracker**: Test sends route strictly to the user's own inbox (`SAFE_MODE=true` enforced server-side), and a pure state-machine tracker schedules follow-ups at day 3 and day 7, halting them automatically when a founder replies.

Every module was built test-first (20 test suites, 164 unit, UI, and adversarial tests) before wiring the interface.

## Data sourcing

Mapped targets investment banks; Overlap targets Indian startups where an early-career full-stack or AI engineer would want to ship real product work. Rather than scraping LinkedIn or buying a noisy bulk list, I built a reproducible pipeline (`scripts/seed-yc.ts`, `scripts/fetch-founders.ts`, and `scripts/build-dataset.ts`) around public, terms-compliant sources:

1. **Seed pool (`yc-oss/api`)**: The open community dataset `yc-oss/api` syncs daily from Y Combinator's public Algolia index without authentication. Out of 6,414 total companies, 232 list an Indian location and 165 are active. After filtering out entries without a company mail domain (for example, companies pointing only to a Play Store listing), 162 active Indian YC startups remained.
2. **"Would I want to work there" rubric (100 points)**: To select startups where a founding-track intern gets high ownership and mentorship, `scoreRubric` scores each company deterministically:
   - **Stage (up to 25 pts)**: Early stage scores 25; Growth scores 10 (early-stage teams give interns direct founder access and end-to-end ownership).
   - **Hiring signal (up to 25 pts)**: Actively hiring scores 25; unlisted scores 0.
   - **Team size (up to 20 pts)**: 10 to 100 people scores 20 (big enough to have engineering mentorship, small enough to avoid bureaucracy); under 10 scores 8; 101 to 300 scores 12; above 300 scores 0.
   - **Sector and technical depth (up to 25 pts)**: B2B scores 20, Fintech 18, Consumer 15, Healthcare/Education 12, plus a 5-point bonus for AI, Developer Tools, ML, or SaaS tags.
   - **Batch recency (up to 10 pts)**: 2021 or newer scores 10; 2018 to 2020 scores 5.
3. **Curated YC + non-YC mix (82 startups, 161 founders)**: Taking the top YC India companies scoring 73+ and adding 11 non-YC Indian product startups (Sarvam AI, Composio, Sprinto, Atlan, Ultrahuman, Smallcase, Pixxel, Rocketlane, SuperOps, Juspay, and Scrut Automation) produced **82 startups** and **161 founders**.
4. **Founder background enrichment with mandatory URLs**: Public YC company pages (`ycombinator.com/companies/<slug>`, explicitly allowed by YC's `robots.txt`), company about pages, and public press profiles (Forbes India, Inc42, Wikipedia, NTU Alumni, Blume Ventures) provided verified education or prior-company facts for **103 of the 161 founders**. Every single fact stores its source URL; zero LinkedIn pages were scraped.

## Email-finding method

### Pipeline design

For any founder and startup domain, `src/lib/emailFinder/emailFinder.ts` and `src/server/smtpProbe.ts` run a five-step verification sequence without sending a single email:

1. **Name normalisation and pattern generation**: Strip honorifics (`Dr.`, `Prof.`), accents, and punctuation, then generate candidate addresses ordered by prevalence at Indian startups: `first@domain`, `first.last@domain`, `firstlast@domain`, `flast@domain`, `firstl@domain`, `f.last@domain`, and `last@domain` (with an initials fallback when a founder lists only initials).
2. **DNS MX lookup and provider fingerprinting**: Resolve MX records, sort by priority, and classify the mail host (`Google Workspace`, `Microsoft 365`, `Zoho`, or `Other`). Domains with zero MX records or `ENOTFOUND` are marked `invalid` immediately.
3. **Catch-all probe**: Open a TCP connection to the primary MX server on port 25, send `EHLO` and `MAIL FROM`, and issue `RCPT TO` for a guaranteed non-existent address (`zz-overlap-check-<random>@domain`). If the server returns `250 OK` for a random address, the domain accepts all mail at the gateway and individual patterns cannot be distinguished via SMTP alone; the status is recorded as `risky` (catch-all) with `first@domain` as the highest-prior guess.
4. **Candidate `RCPT TO` probe (zero `DATA`)**: If the random address is rejected (`550`), probe the candidate patterns in order on the same session and issue `QUIT` immediately after `RCPT TO`. Because `DATA` is never sent, no message is ever delivered. The first `250` match is marked `verified` (confidence `0.95` on Google Workspace and Microsoft 365, `0.90` on other hosts). Temporary `4xx` responses (greylisting) map to `unknown`.
5. **Public confirmation**: Cross-check public press/contact pages or git commit metadata when a domain is catch-all.

### Real 30-founder sample results

Because outbound TCP port 25 is open on a residential/local connection (whereas AWS, GCP, DigitalOcean, and Vercel block outbound port 25 by default to curb spam), I ran `scripts/build-dataset.ts` live against **30 founders across 30 distinct Indian startup domains**. Full results are committed in `data/verification-sample.csv`:

| Outcome | Count (out of 30) | Share | Example findings from `data/verification-sample.csv` |
| --- | --- | --- | --- |
| `verified` (250 on specific pattern, 550 on random) | 8 | 26.7% | `vivek@sarvam.ai`, `amit@weekday.works`, `deepti@kodo.com`, `aayush@scrut.io`, `sambhav@fampay.in` |
| `risky` (catch-all domain accepted random probe) | 20 | 66.7% | `bolna.ai`, `composio.dev`, `algotest.in`, `superkalam.com` (mostly Google Workspace startups with catch-all enabled) |
| `invalid` (all 7 patterns rejected with 550) | 2 | 6.7% | `surebright.com` (Microsoft 365), `neodocs.in` (Zoho) |

Two empirical lessons stand out from running this on real Indian startups rather than assuming textbook behaviour: first, **two-thirds of early-stage Indian startups on Google Workspace enable catch-all routing**, so any verifier claiming 95% certainty from SMTP probes alone is overstating confidence; second, when a non-catch-all startup accepts an address (`8/8` verified hits), **`first@domain` won every single time** at seed-to-Series-B team sizes.

### Cost per 1,000 founders

| Approach | Cost per 1,000 founders | Pros and trade-offs |
| --- | --- | --- |
| **Self-hosted open-source (`Overlap smtpProbe` or MIT-licensed Reacher)** | **$0.00 to $5.00** | $0 from a local network with port 25 open; about $4 to $5/mo prorated on a port-25-unblocked VPS (such as Hetzner) or SMTP proxy. Full control, zero per-lookup fee, cannot resolve catch-all domains alone. |
| **NeverBounce (Pay-As-You-Go)** | **$8.00** | Simple PAYG rate at <=10k volume; still marks most catch-alls as `accept_all` unless paired with activity signals. |
| **Hunter.io (Data Platform API)** | **$11.00** (or $4.18 to $12.25 on monthly plans) | Combines historical web-crawled pattern data with SMTP checks, useful for guessing patterns on catch-all domains. |
| **ZeroBounce (Pay-As-You-Go entry)** | **about $12.90** ($9.90 on subscription) | Adds abuse/trap detection and activity scoring. |
| **Apollo.io (Credit equivalent)** | **$15.00 to $25.00** | Bundled with B2B contact database seats; overkill for a focused 1,000-founder list. |
| **Recommended hybrid cascade** | **about $5.30** | Run our free DNS + SMTP probe on all 1,000 founders first (around 330 resolved directly as `verified` or `invalid` for $0), then spend paid pattern/enrichment credits only on the remaining 670 catch-all domains. |

## Matching and personalisation

### Explainable ranking formula

Black-box cosine scores make poor UX because a candidate cannot tell *why* a founder ranked first. Overlap (`src/lib/match/rank.ts`) computes a bounded 0 to 100 score from six interpretable components:

`score = round(100 * (0.30*E + 0.20*C + 0.25*S + 0.10*L + 0.10*H + 0.05*R))`

- **E (Education, 30%)**: `1.0` for an exact canonical institution match (`IIT Bombay` == `IIT Bombay`), `0.4` for a shared institution family (`IIT Delhi` and `IIT Bombay` both belong to the IIT network, phrased explicitly without pretending they attended the same campus), `0` otherwise.
- **C (Past company, 20%)**: `1.0` when the candidate's confirmed employment history shares a prior employer with the founder (for example, both worked at Razorpay or Freshworks).
- **S (Sector and semantic fit, 25%)**: Instant keyword overlap against industry, tags, and one-liner on initial load, upgraded in-browser by `Xenova/all-MiniLM-L6-v2` mean-pooled cosine similarity between the candidate's confirmed skills/interests and the startup's description.
- **L (Location, 10%)**: `1.0` on canonical Indian city match (`Bangalore` and `Bengaluru`, `Gurgaon` and `Gurugram`, `Bombay` and `Mumbai` normalised).
- **H (Hiring signal, 10%)**: `1.0` if actively hiring, `0.5` if unknown, `0` if explicitly not hiring.
- **R (Role fit, 5%)**: Routes engineering candidates toward CTO/technical co-founders (`1.0`) and product/growth/founder's-office candidates toward CEOs (`1.0`), `0.5` otherwise.

Every non-zero overlap emits a human-readable reason string plus the founder's public source URL. Ties break alphabetically so rankings never jitter.

### Keeping emails true and personal

Personalisation is constrained at three independent layers (`compose.ts`, `generate.ts`, and `validate.ts`):

1. **Fact-gated prompt construction**: Unconfirmed CV chips are excluded before prompt assembly. The prompt supplies only confirmed candidate facts, verified overlaps, and the startup's sourced one-liner.
2. **Hard truthfulness and style validator (`validateDraft`)**: Every generated or hand-edited draft is checked deterministically:
   - Any institution or company detected in the body that is absent from `allowedFor(profile, match)` triggers `unsupported-claim`.
   - Any mid-sentence proper noun (capitalised token outside a neutral greeting/day/acronym allow-list) or number/percentage absent from the allowed facts triggers `unsupported-claim`.
   - Stock AI tells (`"hope this email finds you"`, `"I came across your profile"`, `"leverage"`, `"synergy"`, `"passionate about"`, `"quick question"`, `"it's not about"`), em dashes, drafts exceeding 120 words, missing questions, or multiple questions are rejected.
3. **Retry then deterministic fallback**: `generateDraft` gives the local LLM up to two attempts; if the model still hallucinates or WebGPU is unavailable, it falls back seamlessly to `composeDraft`, which builds a peer-level plain-text email strictly from verified facts and passes `validateDraft` across every scenario in our test matrix.

## Tools and AI used

| Layer | Tool / Open-Source Model | How it was used |
| --- | --- | --- |
| In-browser LLM | `@mlc-ai/web-llm` running `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` (Apache-2.0) | Runs quantized 4-bit instruction inference directly on the user's GPU via WebGPU with zero API keys and zero server inference cost. |
| In-browser embeddings | `@huggingface/transformers` running `Xenova/all-MiniLM-L6-v2` (`q8`) | Computes normalized sentence embeddings in the browser to score semantic fit between candidate skills and startup descriptions. |
| Client PDF extraction | `pdfjs-dist` (Mozilla PDF.js) | Extracts line-preserving text from uploaded PDF CVs client-side after validating file size (`<=5 MB`) and `%PDF-` magic bytes. |
| Design system and lint | Hallmark (`Coral` theme, app-screen scope) + `sloplint` | Generated OKLCH colour/spacing tokens and audited all CSS and TSX views (`0 FAIL, 0 REFLEX, 0 WARN`). |
| AI coding workflow | Agentic IDE with strict red-green TDD and adversarial break-it suites | Used to scaffold vertical slices test-first, enrich founder citations from public web sources, and stress-test XSS, ReDoS, race conditions, and SMTP state handling. |

## Tech stack and architecture

- **Frontend**: React 19, TypeScript (strict mode + `noUncheckedIndexedAccess`), Vite 8, React Router 7, CSS custom-property design tokens (`tokens.css`, `base.css`, `app.css`). No heavy UI component library was used so the correspondence-sheet layout and typography stay intentional and lightweight (around 190 kB gzipped app shell, with PDF.js, Transformers.js, and WebLLM code-split via dynamic `import()`).
- **Persistence**: IndexedDB via Dexie (`src/lib/storage/db.ts`), wrapping tracker updates in read-write transactions so concurrent state transitions remain atomic. Keeping profile and CV data in IndexedDB means user resumes never touch a server.
- **Backend API**: Two minimal Vercel serverless functions (`api/send.ts` and `api/mx.ts`) backed by pure, dependency-injected handlers (`src/server/send.ts` and `src/server/mx.ts`):
  - `POST /api/send` validates payloads, blocks CRLF and ASCII control-character header injection, enforces per-IP rate limiting (`10 req/min`), and enforces `SAFE_MODE !== "false"` so Nodemailer delivers exclusively to `OWNER_EMAIL` with `[test for <founder>]` prepended to the subject.
  - `GET /api/mx` validates public domain names (blocking localhost, raw IPs, and internal TLDs against SSRF) and resolves live DNS MX records.
- **Offline data pipeline**: Node/TypeScript scripts (`scripts/seed-yc.ts`, `scripts/fetch-founders.ts`, `scripts/build-dataset.ts`) + raw TCP `node:net` SMTP `RCPT TO` prober (`src/server/smtpProbe.ts`).

## Costs

### Current prototype cost: ₹0 / $0 per month

- **Hosting and serverless functions**: Vercel Hobby free tier ($0).
- **Database and storage**: Static `startups.json` bundled with the app + browser IndexedDB ($0).
- **LLM and embeddings**: Open-source WebLLM + Transformers.js executed on the client device ($0, zero API keys).
- **Test email delivery**: Personal Gmail SMTP with an App Password ($0 within personal test limits).

### Projected monthly cost at scale

| Scale | Monthly active candidates | Emails drafted / mo | Infrastructure required | Estimated monthly cost |
| --- | --- | --- | --- | --- |
| **1,000 users** | 1,000 | 25,000 | Vercel Pro ($20) + Supabase/Neon Postgres free/entry ($0 to $19) + self-hosted `vLLM` / Groq-class open-weight Llama-3.1-8B fallback for non-WebGPU devices (15M tokens, about $3) + Hetzner VPS for weekly founder refresh & SMTP checks ($5) | **about $28 to $47 / mo** |
| **10,000 users** | 10,000 | 250,000 | Vercel Pro ($20) + Managed Postgres with `pgvector` ($25) + open-weight LLM inference (150M tokens, about $25) + hybrid email verification on 5,000 net-new founders/mo (about $27) + transactional/OAuth Gmail queue workers on Fly.io/Railway ($15) | **about $112 / mo** ($0.011 per active user) |

## Limitations and trade-offs

1. **WebGPU browser requirement and first-run download**: `Qwen2.5-1.5B` requires a WebGPU-capable desktop browser (Chrome/Edge 113+) and caches roughly 1 GB of weights on first use. On mobile or unsupported browsers, Overlap drops automatically to the deterministic fact-only composer: accurate and fast, though less varied in phrasing.
2. **Catch-all startup domains (`66.7%` of sample)**: Pure SMTP `RCPT TO` probing cannot prove which mailbox prefix is active behind a catch-all Google Workspace gateway. We surface `Catch-all domain` honestly in the UI rather than faking a green badge.
3. **Port 25 blocked on serverless hosts**: Live `GET /api/mx` runs on Vercel, whereas `RCPT TO` mailbox probing runs in the offline build pipeline (or requires a port-25-unblocked VPS/proxy in production).
4. **Local-only tracker state and manual reply logging**: Storing contacts in IndexedDB eliminates login friction and protects privacy, at the cost of cross-device sync and automatic IMAP/Gmail webhook reply detection.
5. **Public-source bias in founder history**: Avoiding LinkedIn scraping keeps the pipeline ethical and durable, which means 58 of the 161 founders have role and company context without a confirmed university on record.

## Beyond the product (brownie points)

If I were owning this product at Proofr and taking it beyond Mapped for startup hiring in India, I would evolve it in four directions:

1. **Live "why now" engineering triggers**: Shared college gets an email opened; timely product context gets a reply. A nightly worker can watch each startup's public GitHub releases, engineering blog RSS, product launches, and career-page diffs (`jobs` page hash changes), turning generic outreach into *"Saw Composio shipped MCP auth support yesterday; built a similar OAuth token broker at..."*, still gated by the same receipt ledger so triggers stay 100% cited.
2. **Deliverability-safe Gmail OAuth + reply classification**: Replace manual status clicks with per-user Gmail OAuth (`gmail.send` and narrow thread-only metadata read on outbound message IDs), enforce daily ramp caps (15 to 25 personalised emails/day, plain text only, zero open-tracking pixels), and auto-halt follow-up cadences the moment a founder replies or an out-of-office header lands.
3. **Warm-path discovery across the Proofr community**: Cold email is the floor; warm intros convert 5x to 10x higher. Because Proofr sits inside a talent and startup community, Overlap can map second-degree paths (*"2 Proofr community members interned at Sprinto last summer"*) and let a candidate request a vetted peer referral before sending cold mail.
4. **Product direction as a two-sided hiring wedge**: Mapped is a single-player student utility. For Proofr, candidate outreach data is a real-time demand and quality signal: when ten strong IIT/BITS/open-source builders with verified project receipts reach out to the same seed-stage founder, Proofr can flip the workflow, offering time-strapped Indian founders a curated, pre-verified shortlist of high-intent builders who already understand their product and turning a free B2C career tool into a zero-CAC B2B hiring pipeline.
