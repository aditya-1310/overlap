// Pure handler for POST /api/send. The transport is injected, so the safety rules can be
// tested without a mail server. Safe mode is ON unless SAFE_MODE is exactly "false".

export interface OutgoingMail {
  from: string;
  to: string;
  subject: string;
  text: string;
}

export interface MailTransport {
  send(m: OutgoingMail): Promise<void>;
}

export interface SendEnv {
  OWNER_EMAIL?: string;
  FROM_EMAIL?: string;
  SAFE_MODE?: string;
  ALLOWED_RECIPIENTS?: string; // comma-separated, only read when safe mode is off
}

export interface SendResult {
  status: number;
  body: Record<string, unknown>;
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;
const MAX_BODY = 10_000;
const MAX_SUBJECT = 200;

const fail = (status: number, error: string): SendResult => ({ status, body: { error } });

// "me@gmail.com" -> "m*@gmail.com": enough for the owner to recognise, useless to a visitor.
const mask = (email: string) => email.replace(/^(.)[^@]*/, "$1*");

export async function handleSend(method: string, payload: unknown, env: SendEnv, transport: MailTransport): Promise<SendResult> {
  if (method !== "POST") return fail(405, "Use POST.");
  const owner = env.OWNER_EMAIL?.trim();
  if (!owner || !EMAIL.test(owner)) return fail(500, "Sending is not configured on the server.");

  if (!payload || typeof payload !== "object") return fail(400, "Expected a JSON object with to, subject and body.");
  const { to, subject, body } = payload as Record<string, unknown>;
  if (typeof to !== "string" || typeof subject !== "string" || typeof body !== "string") {
    return fail(400, "to, subject and body must be strings.");
  }
  if (/[\u0000-\u001F\u007F]/.test(to) || /[\u0000-\u001F\u007F]/.test(subject)) {
    return fail(400, "Control characters and line breaks are not allowed in the recipient or subject.");
  }
  const recipient = to.trim();
  if (!EMAIL.test(recipient)) return fail(400, "The recipient is not a single valid email address.");
  if (!subject.trim() || subject.length > MAX_SUBJECT) return fail(400, "The subject is empty or too long.");
  if (!body.trim()) return fail(400, "The body is empty.");
  if (body.length > MAX_BODY) return fail(413, "The body is too long.");

  const safeMode = env.SAFE_MODE !== "false";
  let deliverTo = owner;
  let finalSubject = subject.trim();
  if (safeMode) {
    finalSubject = `[test for ${recipient}] ${finalSubject}`;
  } else {
    const allowed = (env.ALLOWED_RECIPIENTS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!allowed.includes(recipient.toLowerCase())) return fail(403, "This recipient is not on the server's allow-list.");
    deliverTo = recipient;
  }

  try {
    await transport.send({ from: env.FROM_EMAIL?.trim() || owner, to: deliverTo, subject: finalSubject, text: body });
  } catch {
    return fail(502, "The mail server rejected the message. Check the server's SMTP settings.");
  }
  return { status: 200, body: { deliveredTo: safeMode ? mask(deliverTo) : deliverTo, intendedFor: recipient, safeMode } };
}
