import { connect, type Socket } from "node:net";
import type { ProbeResult } from "../lib/emailFinder/emailFinder";

export interface ProbeOptions {
  port?: number;
  heloName: string;
  mailFrom: string;
  timeoutMs?: number;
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
  let waiter: { resolve: (code: number) => void; reject: (e: Error) => void } | null = null;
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
      buffer = "";
      waiter.resolve(Number(m[1]));
      waiter = null;
    }
  });
  sock.on("error", (e) => failAll(e));
  sock.on("close", () => failAll(new Error("connection closed by server")));

  const reply = () =>
    new Promise<number>((resolve, reject) => {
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
    if (greet !== 220) throw new Error(`unexpected greeting ${greet}`);
    if ((await command(`EHLO ${opts.heloName}`)) !== 250) throw new Error("EHLO refused");
    const results: Record<string, ProbeResult> = {};
    if ((await command(`MAIL FROM:<${opts.mailFrom}>`)) !== 250) {
      for (const e of emails) results[e] = "unknown";
    } else {
      for (const e of emails) {
        const code = await command(`RCPT TO:<${e}>`);
        results[e] = code >= 200 && code < 300 ? "accept" : code >= 500 ? "reject" : "unknown";
      }
    }
    await command("QUIT").catch(() => 221);
    return results;
  } finally {
    sock.removeAllListeners("close");
    sock.end();
    setTimeout(() => sock.destroy(), 200).unref();
  }
}
