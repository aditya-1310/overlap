# Overlap

Live app: https://overlap-mauve-nine.vercel.app

Overlap is a local-first cold-outreach tool built for candidates reaching founders at Indian startups. You add your CV, confirm the exact facts Overlap may cite, rank 161 founders across 82 curated Indian startups by shared background, inspect every sentence of your email draft against its source receipts, and track follow-ups and replies.

## Key capabilities

- **Client-side CV parsing and fact confirmation**: Parses PDF CVs in the browser with `pdfjs-dist` and extracts canonical schools, past companies, skills, and interests. Unconfirmed facts are excluded from both ranking and email generation.
- **Curated Indian startup and founder pool**: 82 startups (71 active Y Combinator India companies from `yc-oss/api` plus 11 independent Indian product startups) and 161 founders, with public source URLs on every background fact and live DNS MX + SMTP `RCPT TO` verification results on a 30-founder sample (`data/verification-sample.csv`).
- **Explainable 6-factor matching**: Combines shared institution (`30%`), shared past company (`20%`), sector and local `all-MiniLM-L6-v2` semantic similarity (`25%`), city (`10%`), hiring status (`10%`), and founder role fit (`5%`), outputting plain-English reasons.
- **Source receipt ledger and truthfulness validator**: Pairs every sentence of a draft with its CV line or public founder URL. Flags invented companies, names, numbers, stock AI phrases, em dashes, drafts over 120 words, or missing questions in real time.
- **Open-source in-browser AI with deterministic fallback**: Uses `Qwen2.5-1.5B-Instruct` via WebLLM (WebGPU) with zero API keys, falling back automatically to a deterministic fact-only composer when WebGPU is unavailable or when a model draft fails verification.
- **Safe-mode test send and outreach tracker**: `POST /api/send` enforces `SAFE_MODE` on the server so test sends always route to `OWNER_EMAIL`, never to real founders. The tracker schedules day-3 and day-7 follow-ups, halts them on reply, and exports formula-safe CSVs.

## Quick start (no API keys required)

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:5173`. Click **Load sample student CV** on the Background screen (or upload your own PDF CV) to run the complete flow immediately.

## Optional: configure Gmail SMTP for server test sends

Without `.env`, you can test-send via **Open in mail app** (addressed to your own inbox) and log sends in the tracker. To send live test emails through `POST /api/send`:

1. Copy `.env.example` to `.env`.
2. Set `OWNER_EMAIL`, `FROM_EMAIL`, `SMTP_USER`, and a 16-character Google App Password in `SMTP_PASS`. Keep `SAFE_MODE=true`.

 Never commit `.env`.

## Scripts

- `npm run dev`: Start Vite dev server.
- `npm test`: Run all 20 Vitest unit, integration, and adversarial break-it suites (164 tests).
- `npm run typecheck`: Run strict TypeScript check.
- `npm run build`: Typecheck and build production bundle to `dist/`.
- `npx tsx scripts/seed-yc.ts`: Pull and score active India startups from `yc-oss`.
- `npx tsx scripts/build-dataset.ts`: Merge founder records and run live MX + SMTP `RCPT TO` verification on a 30-founder sample.
