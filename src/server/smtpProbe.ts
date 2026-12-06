import { connect, type Socket } from "node:net";
import type { ProbeResult } from "../lib/emailFinder/emailFinder";

export interface ProbeOptions {
  port?: number;
  heloName: string;
  mailFrom: string;
  timeoutMs?: number;
}

export interface SmtpReply {
  code: number;
  text: string; // the full reply, continuation lines included
}

const MAILBOX_UNKNOWN = /user unknown|unknown user|does not exist|doesn't exist|no such (user|mailbox|recipient)|recipient (rejected|not found)|invalid recipient|mailbox (unavailable|not found)|address rejected/i;
const POLICY = /block|spamhaus|banned|blacklist|blocklist|denied|relay|policy|reputation|spam/i;

// Only an answer about the mailbox itself counts as "reject". Policy blocks (5.7.x, blocklists,
// relay denial) say nothing about whether the mailbox exists, so they stay "unknown".
export function classifyRcpt({ code, text }: SmtpReply): ProbeResult {
  if (code >= 200 && code < 300) return "accept";
  if (code < 500 || code >= 600) return "unknown";
  if (/\b5\.1\.\d{1,3}\b/.test(text)) return "reject";
  // Microsoft 365 directory-based edge blocking: "550 5.4.1 Recipient address rejected: Access denied"
  // means the mailbox is not in the tenant's directory, despite the policy-sounding wording.
  if (/\b5\.4\.1\b/.test(text) && /recipient address rejected/i.test(text)) return "reject";
  if (POLICY.test(text)) return "unknown";
  return MAILBOX_UNKNOWN.test(text) ? "reject" : "unknown";
}

const SAFE_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

// Asks a mail server whether each mailbox exists: EHLO, MAIL FROM, RCPT TO per address, QUIT.
// It never sends DATA, so no message is ever delivered.
export async function smtpProbe(host: string, emails: string[], opts: ProbeOptions): Promise<Record<string, ProbeResult>> {
  for (const e of [...emails, opts.mailFrom]) {
    if (!SAFE_ADDRESS.test(e)) throw new Error(`invalid address: ${JSON.stringify(e)}`);
  }
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const sock: Socket = connect({ host, port: opts.port ?? 25 });
  sock.setEncoding("utf8");

  let buffer = "";
  let waiter: { resolve: (r: SmtpReply) => void; reject: (e: Error) => void } | null = null;
  let failure: Error | null = null;

  const failAll = (e: Error) => {
    failure ??= e;
    waiter?.reject(failure);
    waiter = null;
  };
  sock.on("data", (chunk: string) => {
    buffer += chunk;
    // A complete reply ends with a line "NNN text" (no dash after the code).
    const m = buffer.match(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/);
    if (m && waiter) {
      const text = buffer.replace(/\r\n$/, "");
      buffer = "";
      waiter.resolve({ code: Number(m[1]), text });
      waiter = null;
    }
  });
  sock.on("error", (e) => failAll(e));
  sock.on("close", () => failAll(new Error("connection closed by server")));

  const reply = () =>
    new Promise<SmtpReply>((resolve, reject) => {
      if (failure) return reject(failure);
      const timer = setTimeout(() => reject(new Error(`SMTP timed out after ${timeoutMs} ms`)), timeoutMs);
      waiter = {
        resolve: (c) => (clearTimeout(timer), resolve(c)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      };
    });
  const command = async (line: string) => {
    sock.write(`${line}\r\n`);
    return reply();
  };

  try {
    const greet = await reply();
    if (greet.code !== 220) throw new Error(`unexpected greeting ${greet.code}`);
    if ((await command(`EHLO ${opts.heloName}`)).code !== 250) throw new Error("EHLO refused");
    const results: Record<string, ProbeResult> = {};
    if ((await command(`MAIL FROM:<${opts.mailFrom}>`)).code !== 250) {
      for (const e of emails) results[e] = "unknown";
    } else {
      for (const e of emails) {
        results[e] = classifyRcpt(await command(`RCPT TO:<${e}>`));
      }
    }
    await command("QUIT").catch(() => null);
    return results;
  } finally {
    sock.removeAllListeners("close");
    sock.end();
    setTimeout(() => sock.destroy(), 200).unref();
  }
}
