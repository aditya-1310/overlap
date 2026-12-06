// Parses the public YC company page (ycombinator.com/companies/<slug>), which embeds
// its data as entity-encoded JSON in a data-page attribute. robots.txt allows these pages.

export interface YcFounder {
  name: string;
  title: string;
  bio: string;
  linkedin?: string;
  twitter?: string;
}

export interface YcPage {
  city?: string;
  yearFounded?: number;
  founders: YcFounder[];
}

// YC double-encodes: the attribute is entity-encoded JSON whose strings carry entities too.
const codePoint = (ref: string, n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ref);

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]{1,6});/gi, (ref, h: string) => codePoint(ref, parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (ref, d: string) => codePoint(ref, Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

interface RawFounder {
  full_name?: string | null;
  title?: string | null;
  founder_bio?: string | null;
  linkedin_url?: string | null;
  twitter_url?: string | null;
}

export function parseYcCompanyPage(html: string): YcPage {
  const m = html.match(/data-page="([^"]+)"/);
  if (!m?.[1]) return { founders: [] };
  let company: { city?: string; year_founded?: number; founders?: RawFounder[] } | undefined;
  try {
    company = JSON.parse(decodeEntities(m[1]))?.props?.company;
  } catch {
    return { founders: [] };
  }
  if (!company) return { founders: [] };
  const founders = (company.founders ?? [])
    .filter((f) => f.full_name && f.full_name.trim())
    .map((f) => {
      const out: YcFounder = { name: f.full_name!.trim(), title: f.title?.trim() ?? "", bio: decodeEntities(f.founder_bio?.trim() ?? "") };
      if (f.linkedin_url) out.linkedin = f.linkedin_url;
      if (f.twitter_url) out.twitter = f.twitter_url;
      return out;
    });
  return { city: company.city || undefined, yearFounded: company.year_founded || undefined, founders };
}
