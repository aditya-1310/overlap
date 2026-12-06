import { createServer, type Server, type Socket } from "node:net";
import { smtpProbe } from "./smtpProbe";

type Behaviour = {
  greet?: boolean;
  closeAfterGreet?: boolean;
  mailFrom?: string;
  rcpt?: (addr: string) => string;
};

// A tiny fake mail server that records every command it receives.
async function fakeSmtp(b: Behaviour): Promise<{ port: number; commands: string[]; server: Server }> {
  const commands: string[] = [];
  const server = createServer((sock: Socket) => {
    if (b.greet === false) return; // hang
    sock.write("220 fake.test ESMTP\r\n");
    if (b.closeAfterGreet) return void sock.end();
    let buf = "";
    sock.on("data", (d) => {
      buf += d.toString();
      let i: number;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        commands.push(line);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO") sock.write("250-fake.test hello\r\n250-SIZE 1000\r\n250 OK\r\n");
        else if (cmd === "MAIL") sock.write(`${b.mailFrom ?? "250 OK"}\r\n`);
        else if (cmd === "RCPT") sock.write(`${(b.rcpt ?? (() => "250 OK"))(line)}\r\n`);
        else if (cmd === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("502 not implemented\r\n");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  return { port, commands, server };
}

const opts = (port: number) => ({ port, heloName: "probe.test", mailFrom: "probe@probe.test", timeoutMs: 1500 });

describe("smtpProbe", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  it("maps 250 to accept and 550 to reject", async () => {
    const f = await fakeSmtp({ rcpt: (l) => (l.includes("real@") ? "250 OK" : "550 5.1.1 no such user") });
    server = f.server;
    const r = await smtpProbe("127.0.0.1", ["real@x.in", "fake@x.in"], opts(f.port));
    expect(r).toEqual({ "real@x.in": "accept", "fake@x.in": "reject" });
  });

  it("maps temporary 4xx answers (greylisting) to unknown", async () => {
    const f = await fakeSmtp({ rcpt: () => "451 4.7.1 try again later" });
    server = f.server;
    expect(await smtpProbe("127.0.0.1", ["a@x.in"], opts(f.port))).toEqual({ "a@x.in": "unknown" });
  });

  it("never sends DATA, so no email is ever delivered", async () => {
    const f = await fakeSmtp({});
    server = f.server;
    await smtpProbe("127.0.0.1", ["a@x.in", "b@x.in"], opts(f.port));
    expect(f.commands.some((c) => /^DATA/i.test(c))).toBe(false);
    expect(f.commands.at(-1)).toBe("QUIT");
  });

  it("reports unknown for every address when the server refuses our sender", async () => {
    const f = await fakeSmtp({ mailFrom: "550 5.7.1 sender blocked" });
    server = f.server;
    expect(await smtpProbe("127.0.0.1", ["a@x.in"], opts(f.port))).toEqual({ "a@x.in": "unknown" });
  });

  it("times out on a server that never greets", async () => {
    const f = await fakeSmtp({ greet: false });
    server = f.server;
    await expect(smtpProbe("127.0.0.1", ["a@x.in"], { ...opts(f.port), timeoutMs: 300 })).rejects.toThrow(/timed out/i);
  });

  it("fails cleanly when the server hangs up after the greeting", async () => {
    const f = await fakeSmtp({ closeAfterGreet: true });
    server = f.server;
    await expect(smtpProbe("127.0.0.1", ["a@x.in"], opts(f.port))).rejects.toThrow();
  });

  it("refuses addresses that could inject SMTP commands", async () => {
    const f = await fakeSmtp({});
    server = f.server;
    await expect(smtpProbe("127.0.0.1", ["a@x.in>\r\nDATA"], opts(f.port))).rejects.toThrow(/invalid address/i);
    expect(f.commands.some((c) => /^DATA/i.test(c))).toBe(false);
  });
});
