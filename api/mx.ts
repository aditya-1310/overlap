import type { VercelRequest, VercelResponse } from "@vercel/node";
import { resolveMx } from "node:dns/promises";
import { handleMx } from "../src/server/mx.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const out = await handleMx(
    req.method ?? "GET",
    { domain: req.query.domain, name: req.query.name },
    (d) => resolveMx(d),
  );
  res.status(out.status).json(out.body);
}
