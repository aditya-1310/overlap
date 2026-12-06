import type { Contact } from "./tracker";

export interface CsvRowInput {
  contact: Contact;
  founderName: string;
  startupName: string;
  email: string;
}

const HEADER = "founder,startup,email,status,follow_ups,follow_up_at,last_event_at,notes";
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function safeCell(raw: string | number | undefined | null): string {
  const s = String(raw ?? "");
  const defused = FORMULA_PREFIX.test(s) ? `'${s}` : s;
  if (/[",\r\n]/.test(defused) || defused.startsWith("'")) {
    return `"${defused.replace(/"/g, '""')}"`;
  }
  return defused;
}

export function toOutreachCsv(rows: CsvRowInput[]): string {
  const lines = [HEADER];
  for (const r of rows) {
    const lastAt = r.contact.events.at(-1)?.at ?? "";
    const notes = r.contact.events
      .filter((e) => e.note)
      .map((e) => e.note!)
      .join(" | ");
    lines.push(
      [
        r.founderName,
        r.startupName,
        r.email,
        r.contact.status,
        r.contact.followUps,
        r.contact.followUpAt ?? "",
        lastAt,
        notes,
      ]
        .map(safeCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
