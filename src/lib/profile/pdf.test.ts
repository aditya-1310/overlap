import { extractPdfText, validatePdfBytes } from "./pdf";

const encoder = new TextEncoder();
const validPdfBytes = encoder.encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF");

describe("validatePdfBytes", () => {
  it("accepts a valid PDF header within the 5 MB limit", () => {
    expect(validatePdfBytes("resume.pdf", validPdfBytes)).toEqual({ ok: true });
  });

  it("rejects an empty file", () => {
    expect(validatePdfBytes("resume.pdf", new Uint8Array(0))).toMatchObject({ ok: false });
  });

  it("rejects a file larger than 5 MB", () => {
    const huge = new Uint8Array(5 * 1024 * 1024 + 1);
    huge.set(validPdfBytes, 0);
    expect(validatePdfBytes("resume.pdf", huge)).toMatchObject({ ok: false });
  });

  it("rejects a disguised HTML or executable file renamed to .pdf", () => {
    const html = encoder.encode("<!doctype html><script>alert(1)</script>");
    expect(validatePdfBytes("resume.pdf", html)).toMatchObject({ ok: false });
  });

  it("rejects a non-.pdf filename", () => {
    expect(validatePdfBytes("resume.docx", validPdfBytes)).toMatchObject({ ok: false });
  });
});

describe("extractPdfText", () => {
  it("joins extracted pages into line-preserving text when valid", async () => {
    const text = await extractPdfText("cv.pdf", validPdfBytes, async () => [
      "Asha Rao\nB.Tech, IIT Bombay",
      "Intern at Razorpay\nSkills: React, TypeScript, Python",
    ]);
    expect(text).toContain("IIT Bombay");
    expect(text).toContain("Intern at Razorpay");
  });

  it("throws a user-readable error before invoking the parser when bytes are not a PDF", async () => {
    let called = false;
    await expect(
      extractPdfText("cv.pdf", encoder.encode("MZ-exe"), async () => {
        called = true;
        return [];
      }),
    ).rejects.toThrow(/PDF/i);
    expect(called).toBe(false);
  });

  it("surfaces a readable error if the PDF is encrypted or unreadable", async () => {
    await expect(
      extractPdfText("cv.pdf", validPdfBytes, async () => {
        throw new Error("PasswordException");
      }),
    ).rejects.toThrow(/could not read/i);
  });
});
