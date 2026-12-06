import { parseYcCompanyPage } from "./ycPage";

function page(company: unknown): string {
  const json = JSON.stringify({ component: "CompanyShowPage", props: { company } })
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");
  return `<html><body><div id="app" data-page="${json}"></div></body></html>`;
}

describe("parseYcCompanyPage", () => {
  it("reads founders with name, title, bio and public links", () => {
    const html = page({
      city: "Bengaluru",
      year_founded: 2023,
      founders: [
        {
          full_name: "Prateek Sachan",
          title: "Founder/CTO",
          founder_bio: "Previously built and scaled Zomato & Atlassian.",
          linkedin_url: "https://linkedin.com/in/prateek-sachan",
          twitter_url: "https://x.com/xan_ps",
        },
      ],
    });
    const out = parseYcCompanyPage(html);
    expect(out.city).toBe("Bengaluru");
    expect(out.yearFounded).toBe(2023);
    expect(out.founders).toEqual([
      {
        name: "Prateek Sachan",
        title: "Founder/CTO",
        bio: "Previously built and scaled Zomato & Atlassian.",
        linkedin: "https://linkedin.com/in/prateek-sachan",
        twitter: "https://x.com/xan_ps",
      },
    ]);
  });

  it("returns no founders, not an exception, for a page without the data attribute", () => {
    expect(parseYcCompanyPage("<html>maintenance</html>").founders).toEqual([]);
  });

  it("survives malformed JSON in the attribute", () => {
    expect(parseYcCompanyPage('<div data-page="{not json"></div>').founders).toEqual([]);
  });

  it("drops founders that have no name", () => {
    const html = page({ founders: [{ full_name: "", title: "CEO" }, { full_name: "A B", title: null }] });
    expect(parseYcCompanyPage(html).founders.map((f) => f.name)).toEqual(["A B"]);
  });
});
