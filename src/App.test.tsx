// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { App } from "./App";
import { createStore } from "./lib/storage/db";
import type { Startup } from "./lib/types";

const TEST_STARTUPS: Startup[] = [
  {
    id: "composio",
    name: "Composio",
    website: "https://composio.dev",
    domain: "composio.dev",
    oneLiner: "Tool integration layer for AI agents",
    description: "Connects AI agents to external tools.",
    industry: "B2B",
    subindustry: "B2B -> Developer Tools",
    tags: ["AI", "Developer Tools"],
    stage: "early",
    city: "Bengaluru",
    teamSize: 45,
    hiring: true,
    batch: null,
    rubric: { stage: 25, hiring: 25, size: 20, sector: 25, recency: 5, total: 100 },
    sources: ["https://composio.dev"],
    founders: [
      {
        id: "composio--soham-ganatra",
        name: "Soham Ganatra",
        role: "Co-founder & CTO",
        bio: "IIT Bombay CSE graduate, previously at Rubrik.",
        education: [{ institution: "IIT Bombay", source: "https://forbesindia.com/composio" }],
        companies: [{ name: "Rubrik", source: "https://forbesindia.com/composio" }],
        links: {},
        sources: ["https://forbesindia.com/composio"],
        email: {
          candidates: ["soham@composio.dev", "soham.ganatra@composio.dev"],
          best: "soham@composio.dev",
          status: "verified",
          confidence: 0.95,
          provider: "Google Workspace",
        },
      },
    ],
  },
  {
    id: "other-co",
    name: "OtherCo",
    website: "https://otherco.in",
    domain: "otherco.in",
    oneLiner: "Supply chain software for warehouses",
    description: "Warehouse operations.",
    industry: "Industrials",
    tags: [],
    stage: "growth",
    city: "Mumbai",
    teamSize: 120,
    hiring: false,
    batch: "Winter 2020",
    rubric: { stage: 10, hiring: 0, size: 12, sector: 5, recency: 5, total: 32 },
    sources: ["https://otherco.in"],
    founders: [
      {
        id: "other-co--raj-patel",
        name: "Raj Patel",
        role: "Founder & CEO",
        bio: "Logistics operator.",
        education: [],
        companies: [],
        links: {},
        sources: ["https://otherco.in"],
        email: {
          candidates: ["raj@otherco.in"],
          best: "raj@otherco.in",
          status: "unchecked",
          confidence: 0.25,
        },
      },
    ],
  },
];

describe("Overlap end-to-end UI flow (TDD)", () => {
  it("extracts CV facts, lets user confirm them, and ranks the matching founder #1 with reasons", async () => {
    const user = userEvent.setup();
    const store = createStore(`ui-db-${Math.random()}`);

    render(
      <MemoryRouter initialEntries={["/background"]}>
        <App store={store} startups={TEST_STARTUPS} />
      </MemoryRouter>,
    );

    const nameInput = await screen.findByLabelText(/your name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Asha Rao");
    await user.clear(screen.getByLabelText(/your email/i));
    await user.type(screen.getByLabelText(/your email/i), "asha@example.com");

    // Verify the custom PDF picker starts with "No file selected" and shows clear error on invalid PDF upload.
    expect(screen.getByText(/no file selected/i)).toBeInTheDocument();
    const pdfInput = screen.getByLabelText(/upload pdf cv/i);
    const badFile = new File(["not-a-pdf"], "fake.pdf", { type: "application/pdf" });
    await user.upload(pdfInput, badFile);
    expect(await screen.findByText(/valid PDF header/i)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/cv or background text/i),
      "B.Tech, IIT Bombay (2022-2026)\nSoftware Intern at Rubrik\nSkills: TypeScript, React, Rust",
    );
    await user.click(screen.getByRole("button", { name: /extract facts/i }));

    // Extracted facts appear with CV evidence; confirm IIT Bombay, Rubrik, TypeScript, React, uncheck Rust.
    expect(screen.getByText("IIT Bombay")).toBeInTheDocument();
    expect(screen.getByText("Rubrik")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /confirm all/i }));
    await user.click(screen.getByRole("checkbox", { name: /Rust/i }));

    await user.click(screen.getByRole("button", { name: /save and view matches/i }));

    // Ranked matches table: Soham Ganatra ranks above Raj Patel with shared IIT Bombay + Rubrik reasons.
    const rows = await screen.findAllByRole("row");
    expect(within(rows[1]!).getByText("Soham Ganatra")).toBeInTheDocument();
    expect(within(rows[1]!).getByText(/Both studied at IIT Bombay/i)).toBeInTheDocument();
    expect(within(rows[2]!).getByText("Raj Patel")).toBeInTheDocument();
  });

  it("shows an actionable empty state when filters exclude every founder and recovers on Clear filters", async () => {
    const user = userEvent.setup();
    const store = createStore(`ui-db-${Math.random()}`);
    await store.saveProfile({
      name: "Asha Rao",
      email: "asha@example.com",
      facts: [],
      targetRoles: ["engineering"],
      sectors: [],
    });

    render(
      <MemoryRouter initialEntries={["/matches"]}>
        <App store={store} startups={TEST_STARTUPS} />
      </MemoryRouter>,
    );

    const search = await screen.findByLabelText(/search founders or startups/i);
    await user.type(search, "zzzz-nonexistent-startup");

    expect(screen.getByText(/no founders match these filters/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(screen.getByText("Soham Ganatra")).toBeInTheDocument();
  });

  it("opens founder profile, drafts an email with source receipts, catches edited fabrications, sends in safe mode, and tracks reply", async () => {
    const user = userEvent.setup();
    const store = createStore(`ui-db-${Math.random()}`);
    await store.saveProfile({
      name: "Asha Rao",
      email: "asha@example.com",
      facts: [
        { id: "edu-iitb", kind: "education", value: "IIT Bombay", evidence: "B.Tech IIT Bombay", confirmed: true },
        { id: "sk-react", kind: "skill", value: "React", evidence: "Skills: React", confirmed: true },
        { id: "sk-rust", kind: "skill", value: "Rust", evidence: "Skills: Rust", confirmed: false },
      ],
      targetRoles: ["engineering"],
      sectors: ["AI"],
    });

    const sentPayloads: unknown[] = [];
    const fakeSendApi = async (payload: { to: string; subject: string; body: string }) => {
      sentPayloads.push(payload);
      return {
        ok: true as const,
        deliveredTo: "asha@example.com",
        intendedFor: payload.to,
        safeMode: true,
      };
    };

    render(
      <MemoryRouter initialEntries={["/founders/composio--soham-ganatra"]}>
        <App store={store} startups={TEST_STARTUPS} sendApi={fakeSendApi} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: /Soham Ganatra/i })).toBeInTheDocument();
    expect(screen.getAllByText(/soham@composio\.dev/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("link", { name: /draft email/i }));

    // Draft screen: body uses IIT Bombay & React, never unconfirmed Rust, and shows clean truth check.
    const bodyBox = (await screen.findByLabelText(/email body/i)) as HTMLTextAreaElement;
    expect(bodyBox.value).toContain("IIT Bombay");
    expect(bodyBox.value).not.toContain("Rust");
    expect(screen.getByText(/no unsupported names or numbers/i)).toBeInTheDocument();

    // Break-it test: inject an invented company, invented metric, em-dash, and AI-tell!
    const cleanBody = bodyBox.value;
    await user.clear(bodyBox);
    await user.type(
      bodyBox,
      "Hi Soham,\n\nI hope this email finds you well \u2014 I led growth at Google and grew revenue 300%.\n\nChat?\n\nThanks,\nAsha Rao",
    );

    const alertRegion = screen.getByRole("complementary", { name: /truth and style checks/i });
    expect(within(alertRegion).getAllByText(/Google/).length).toBeGreaterThan(0);
    expect(within(alertRegion).getAllByText(/300%/).length).toBeGreaterThan(0);
    expect(within(alertRegion).getByText(/em dash/i)).toBeInTheDocument();

    // Restore verified draft and send test email in safe mode.
    await user.click(screen.getByRole("button", { name: /reset to fact-only draft/i }));
    expect((screen.getByLabelText(/email body/i) as HTMLTextAreaElement).value).toBe(cleanBody);

    // A safe-mode test copy goes to the server's own inbox and does NOT mark the founder as contacted.
    await user.click(screen.getByRole("button", { name: /send test copy/i }));
    expect(await screen.findByText(/test copy delivered to asha@example\.com/i)).toBeInTheDocument();
    expect(sentPayloads).toHaveLength(1);
    expect((await store.getContact("composio--soham-ganatra"))?.status).not.toBe("sent");

    // The brief forbids emailing real founders: Gmail opens a test addressed to the user, tagged with
    // the intended founder, and the user marks it sent for the tracker.
    const gmail = screen.getByRole("link", { name: /test in gmail/i });
    const href = gmail.getAttribute("href")!;
    expect(href).toContain("to=asha%40example.com");
    expect(href).not.toContain("to=soham");
    expect(decodeURIComponent(href)).toContain("[test for soham@composio.dev]");
    expect(gmail.getAttribute("target")).toBe("_blank");
    await user.click(screen.getByRole("button", { name: /mark as sent/i }));
    expect(await screen.findByRole("button", { name: /marked as sent/i })).toBeDisabled();

    // Navigate to Outreach tracker and mark as replied.
    await user.click(screen.getByRole("link", { name: /tracker/i }));
    expect(await screen.findByText("Soham Ganatra")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /mark replied/i }));
    const trackerTable = screen.getByRole("table");
    expect(await within(trackerTable).findByText(/^replied$/i)).toBeInTheDocument();
    expect(within(trackerTable).getByText("None")).toBeInTheDocument();
  });

  it("keeps the user's edits when the local model cannot load", async () => {
    const user = userEvent.setup();
    const store = createStore(`ui-db-${Math.random()}`);
    await store.saveProfile({ name: "Asha Rao", facts: [], targetRoles: ["engineering"], sectors: [] });
    render(
      <MemoryRouter initialEntries={["/draft/composio--soham-ganatra"]}>
        <App store={store} startups={TEST_STARTUPS} loadLlm={() => Promise.reject(new Error("no WebGPU"))} />
      </MemoryRouter>,
    );
    const body = (await screen.findByLabelText(/email body/i)) as HTMLTextAreaElement;
    await user.type(body, " PS: my own line");
    await user.click(screen.getByRole("button", { name: /rewrite with local/i }));
    expect(await screen.findByText(/no WebGPU/i)).toBeInTheDocument();
    expect((screen.getByLabelText(/email body/i) as HTMLTextAreaElement).value).toContain("PS: my own line");
  });

  it("asks for a background before drafting instead of signing as a placeholder", async () => {
    render(
      <MemoryRouter initialEntries={["/draft/composio--soham-ganatra"]}>
        <App store={createStore(`ui-db-${Math.random()}`)} startups={TEST_STARTUPS} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: /add your background/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/email body/i)).not.toBeInTheDocument();
  });

  it("does not offer an address that the mail server rejected", async () => {
    const store = createStore(`ui-db-${Math.random()}`);
    await store.saveProfile({ name: "Asha Rao", facts: [], targetRoles: ["engineering"], sectors: [] });
    const raj = TEST_STARTUPS[1]!.founders[0]!;
    const rejected: Startup[] = [
      { ...TEST_STARTUPS[1]!, founders: [{ ...raj, email: { candidates: ["raj@otherco.in"], best: null, status: "invalid", confidence: 0 } }] },
    ];
    render(
      <MemoryRouter initialEntries={["/draft/other-co--raj-patel"]}>
        <App store={store} startups={rejected} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/no working address found/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /test in gmail/i }).getAttribute("href")).not.toContain("raj%40otherco.in");
  });

  it("shows one founder per startup by default and every co-founder on request", async () => {
    const user = userEvent.setup();
    const store = createStore(`ui-db-${Math.random()}`);
    await store.saveProfile({ name: "Asha Rao", facts: [], targetRoles: ["engineering"], sectors: [] });
    const composio = TEST_STARTUPS[0]!;
    const cofounder = { ...composio.founders[0]!, id: "composio--karan-vaidya", name: "Karan Vaidya", role: "Co-founder & CEO" };
    const twoFounders: Startup[] = [{ ...composio, founders: [...composio.founders, cofounder] }, TEST_STARTUPS[1]!];
    render(
      <MemoryRouter initialEntries={["/matches"]}>
        <App store={store} startups={twoFounders} />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Soham Ganatra")).toBeInTheDocument();
    expect(screen.queryByText("Karan Vaidya")).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /show every co-founder/i }));
    expect(screen.getByText("Karan Vaidya")).toBeInTheDocument();
  });

  it("finds a co-founder by name without the every-co-founder toggle", async () => {
    const store = createStore(`ui-db-${Math.random()}`);
    await store.saveProfile({ name: "Asha Rao", facts: [], targetRoles: ["engineering"], sectors: [] });
    const composio = TEST_STARTUPS[0]!;
    const cofounder = { ...composio.founders[0]!, id: "composio--karan-vaidya", name: "Karan Vaidya", role: "Co-founder & CEO" };
    const twoFounders: Startup[] = [{ ...composio, founders: [...composio.founders, cofounder] }, TEST_STARTUPS[1]!];
    render(
      <MemoryRouter initialEntries={["/matches?q=karan"]}>
        <App store={store} startups={twoFounders} />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Karan Vaidya")).toBeInTheDocument();
    expect(screen.queryByText("Soham Ganatra")).not.toBeInTheDocument();
  });
});
