import type { VercelRequest, VercelResponse } from "@vercel/node";
import nodemailer from "nodemailer";
import { handleSend, type MailTransport } from "../src/server/send.js";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function rateLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return false;
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const ip = String(req.headers["x-forwarded-for"] ?? req.socket?.remoteAddress ?? "local").split(",")[0]!.trim();
  if (!rateLimit(ip)) {
    res.status(429).json({ error: "Too many test sends. Wait a minute before trying again." });
    return;
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (!smtpUser || !smtpPass) {
    res.status(503).json({
      error: "Test copies are not set up on this server (SMTP_USER, SMTP_PASS and OWNER_EMAIL are missing). You can still open the draft in Gmail and send it yourself.",
      code: "SMTP_UNCONFIGURED",
    });
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_PORT || "465") === "465",
    auth: { user: smtpUser, pass: smtpPass },
  });

  const transport: MailTransport = {
    async send(mail) {
      await transporter.sendMail(mail);
    },
  };

  const out = await handleSend(
    req.method ?? "GET",
    req.body,
    {
      OWNER_EMAIL: process.env.OWNER_EMAIL || smtpUser,
      FROM_EMAIL: process.env.FROM_EMAIL || smtpUser,
      SAFE_MODE: process.env.SAFE_MODE,
      ALLOWED_RECIPIENTS: process.env.ALLOWED_RECIPIENTS,
    },
    transport,
  );
  res.status(out.status).json(out.body);
}
