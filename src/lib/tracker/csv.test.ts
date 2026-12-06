import { toOutreachCsv } from "./csv";
import type { Contact } from "./tracker";

const sample: Contact = {
  founderId: "bolna-ai--prateek-sachan",
  status: "sent",
  followUps: 0,
  followUpAt: "2026-12-09T10:00:00.000Z",
  events: [
    { type: "sent", at: "2026-12-06T10:00:00.000Z" },
    { type: "note", at: "2026-12-06T11:00:00.000Z", note: 'Met at "Bengaluru" meetup,\npromised intro' },
  ],
};

describe("toOutreachCsv", () => {
  it("writes header and properly quotes commas, double-quotes and newlines", () => {
    const csv = toOutreachCsv([
      { contact: sample, founderName: "Prateek Sachan", startupName: "Bolna AI", email: "prateek@bolna.ai" },
    ]);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("founder,startup,email,status,follow_ups,follow_up_at,last_event_at,notes");
    expect(csv).toContain('"Met at ""Bengaluru"" meetup,\npromised intro"');
  });

  it("neutralises spreadsheet formula injection (=, +, -, @, tab, CR) in every cell", () => {
    const evil: Contact = {
      ...sample,
      events: [{ type: "note", at: "2026-12-06T10:00:00.000Z", note: "=CMD|' /C calc'!A0" }],
    };
    const csv = toOutreachCsv([
      { contact: evil, founderName: "+Evil", startupName: "-Corp", email: "@ leak@x.in" },
    ]);
    expect(csv).toContain("\"'=CMD|' /C calc'!A0\"");
    expect(csv).toContain("\"'+Evil\"");
    expect(csv).toContain("\"'-Corp\"");
    expect(csv).toContain("\"'@ leak@x.in\"");
  });

  it("returns just the header row when there are no contacts", () => {
    expect(toOutreachCsv([])).toBe("founder,startup,email,status,follow_ups,follow_up_at,last_event_at,notes\r\n");
  });
});
