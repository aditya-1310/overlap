# Overlap

Live app: https://overlap-mauve-nine.vercel.app

Overlap is a local-first cold-outreach tool for candidates writing to founders of Indian startups. You add your CV, confirm the facts Overlap may cite, and get 159 founders across 81 Indian startups ranked by what you share with them. Every sentence of a draft is checked against its source, and a tracker follows up and logs replies.

## What it does

- **CV parsing in the browser**: `pdfjs-dist` reads the PDF on your machine. Overlap pulls out schools, past companies, skills and interests. A fact is used only after you confirm it.
- **Founder pool**: 81 startups (70 active Y Combinator India companies from `yc-oss/api` and 11 independent Indian startups) with 159 founders. Every background fact keeps its public source URL. A live DNS MX + SMTP `RCPT TO` check on 30 founders is in `data/verification-sample.csv`.
- **Explainable ranking**: shared school (30%), shared past company (20%), sector fit (25%, keywords plus local `all-MiniLM-L6-v2` similarity), city (10%), hiring (10%) and role fit (5%). Each match comes with plain-English reasons. The list shows the best founder per startup by default, with a toggle for every co-founder.
- **Source receipt ledger**: each sentence of the draft sits next to the CV line or public URL behind it. Names, schools, companies and numbers that are not in your confirmed facts or the founder's sources are flagged as you type, along with stock AI phrases, em dashes and drafts over 120 words.
- **Local AI with a fallback**: `Qwen2.5-1.5B-Instruct` runs in the browser through WebLLM (WebGPU), with no API keys. Without WebGPU, or when a model draft fails the checks, the deterministic fact-only draft stays.
- **Test send to yourself, then track**: the draft opens in Gmail (or your mail app) addressed to **your own** inbox, tagged `[test for <founder address>]`. Founders are never emailed. **Mark as sent** starts the tracker, which schedules follow-ups at day 3 and day 7, stops them on a reply, and exports CSV.

## Quick start (no API keys)

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:5173` and click **Load sample student CV** on the Background screen, or upload your own PDF. `npm run dev` also serves the two API routes (`/api/mx`, `/api/send`) through a small Vite plugin, so the local app behaves like the Vercel deployment.

## Optional: server test copies over Gmail SMTP

Without a `.env`, the Gmail and mail-app buttons cover the test send. To also enable **Send test copy (safe mode)** through `POST /api/send`:

1. Copy `.env.example` to `.env`.
2. Set `OWNER_EMAIL`, `FROM_EMAIL`, `SMTP_USER` and a Google App Password in `SMTP_PASS`. Keep `SAFE_MODE=true`: the server then delivers only to `OWNER_EMAIL`, whatever recipient the client asks for.

Never commit `.env`.

## Scripts

- `npm run dev`: Vite dev server with the API routes.
- `npm test`: all Vitest suites (22 files, 211 tests). On a low-memory machine add `--no-file-parallelism`.
- `npm run typecheck`: strict TypeScript check.
- `npm run build`: type check and production build to `dist/`.
- `npx tsx scripts/seed-yc.ts`: pull and score active Indian startups from `yc-oss/api`.
- `npx tsx scripts/build-dataset.ts`: merge founder records, clean them, and run the live MX + SMTP check on a 30-founder sample (needs outbound port 25).
- `npx tsx scripts/clean-dataset.ts`: re-run the idempotent clean-up on `src/data/startups.json`.
