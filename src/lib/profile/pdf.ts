export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

export type PdfValidation = { ok: true } | { ok: false; error: string };
export type PdfPageReader = (bytes: Uint8Array) => Promise<string[]>;

export function validatePdfBytes(fileName: string, bytes: Uint8Array): PdfValidation {
  if (!/\.pdf$/i.test(fileName.trim())) {
    return { ok: false, error: "Choose a .pdf file, or paste your CV text below instead." };
  }
  if (bytes.byteLength === 0) {
    return { ok: false, error: "That PDF file is empty. Upload a readable PDF or paste your CV text." };
  }
  if (bytes.byteLength > MAX_PDF_BYTES) {
    return { ok: false, error: "That PDF is over 5 MB. Export a lighter PDF or paste your CV text." };
  }
  // PDF specification requires "%PDF-" within the first 1024 bytes.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(1024, bytes.byteLength)));
  if (!head.includes("%PDF-")) {
    return { ok: false, error: "That file does not have a valid PDF header. Upload a real PDF or paste your CV text." };
  }
  return { ok: true };
}

async function defaultPdfJsReader(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const pages: string[] = [];
  const count = Math.min(doc.numPages, 25);
  for (let i = 1; i <= count; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let current = "";
    let lastY: number | null = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = Array.isArray(item.transform) ? Number(item.transform[5] ?? 0) : 0;
      if (lastY !== null && Math.abs(y - lastY) > 4) {
        if (current.trim()) lines.push(current.trim());
        current = item.str;
      } else {
        current += (current && !current.endsWith(" ") && !item.str.startsWith(" ") ? " " : "") + item.str;
      }
      lastY = y;
    }
    if (current.trim()) lines.push(current.trim());
    pages.push(lines.join("\n"));
  }
  return pages;
}

export async function extractPdfText(
  fileName: string,
  bytes: Uint8Array,
  readPages: PdfPageReader = defaultPdfJsReader,
): Promise<string> {
  const check = validatePdfBytes(fileName, bytes);
  if (!check.ok) throw new Error(check.error);
  try {
    const pages = await readPages(bytes);
    return pages.join("\n").trim();
  } catch {
    throw new Error("Could not read text from that PDF (it may be scanned or password-protected). Paste your CV text below instead.");
  }
}
