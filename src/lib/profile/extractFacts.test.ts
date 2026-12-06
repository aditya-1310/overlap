import { extractFacts } from "./extractFacts";

const values = (text: string, kind: string) =>
  extractFacts(text)
    .filter((f) => f.kind === kind)
    .map((f) => f.value);

describe("extractFacts: education", () => {
  it("canonicalises the long form of an IIT", () => {
    expect(values("B.Tech, Indian Institute of Technology, Bombay (2019-2023)", "education")).toEqual(["IIT Bombay"]);
  });

  it("canonicalises short aliases like IITB and IIT-B", () => {
    expect(values("Alumnus of IITB", "education")).toEqual(["IIT Bombay"]);
    expect(values("IIT-B, 2018", "education")).toEqual(["IIT Bombay"]);
  });

  it("captures an unknown institution by its University/Institute/College name", () => {
    expect(values("B.E. from Pune Institute of Computer Technology, 2024", "education")).toEqual([
      "Pune Institute of Computer Technology",
    ]);
  });

  it("does not repeat an institution mentioned twice", () => {
    expect(values("BITS Pilani\nBirla Institute of Technology and Science, Pilani", "education")).toEqual(["BITS Pilani"]);
  });
});

describe("extractFacts: companies", () => {
  it("reads a founder bio list of prior companies", () => {
    expect(values("Previously built and scaled Zomato, Tata 1MG, BrowserStack & Atlassian.", "company")).toEqual([
      "Zomato",
      "Tata 1mg",
      "BrowserStack",
      "Atlassian",
    ]);
  });

  it("reads 'role at Company' lines for companies not in the dictionary", () => {
    expect(values("Software Engineer Intern at Acme Labs Pvt Ltd (May 2024 - Jul 2024)", "company")).toEqual(["Acme Labs"]);
  });

  it("reads ex-Company shorthand", () => {
    expect(values("ex-Flipkart, ex-Google", "company")).toEqual(["Flipkart", "Google"]);
  });
});

describe("extractFacts: skills", () => {
  it("canonicalises a skills line", () => {
    expect(values("Skills: react, Node.js, python, Postgres, AWS", "skill")).toEqual([
      "React",
      "Node.js",
      "Python",
      "PostgreSQL",
      "AWS",
    ]);
  });

  it("does not read the English word 'go' as the Go language", () => {
    expect(values("Ready to go the extra mile", "skill")).toEqual([]);
  });

  it("does read Golang as Go", () => {
    expect(values("Built services in Golang", "skill")).toEqual(["Go"]);
  });
});

describe("extractFacts: evidence and robustness", () => {
  it("keeps the source line as evidence for each fact", () => {
    const [fact] = extractFacts("Header\n   Intern at Razorpay, payments team   \nFooter");
    expect(fact?.evidence).toBe("Intern at Razorpay, payments team");
  });

  it("returns nothing for empty or whitespace input", () => {
    expect(extractFacts("")).toEqual([]);
    expect(extractFacts("   \n\t ")).toEqual([]);
  });

  it("marks extracted facts as unconfirmed until the user confirms them", () => {
    expect(extractFacts("IIT Delhi").every((f) => f.confirmed === false)).toBe(true);
  });

  it("handles a 1 MB CV in well under a second", () => {
    const big = "Worked at Razorpay on React and Python.\n".repeat(25_000);
    const t = performance.now();
    const facts = extractFacts(big);
    expect(performance.now() - t).toBeLessThan(1000);
    expect(facts.filter((f) => f.kind === "company").map((f) => f.value)).toEqual(["Razorpay"]);
  });

  it("ignores script-like junk without throwing", () => {
    expect(() => extractFacts("<script>alert(1)</script> \u0000\u0001 IIT Madras")).not.toThrow();
    expect(values("<script>alert(1)</script> IIT Madras", "education")).toEqual(["IIT Madras"]);
  });
});

describe("extractFacts: does not invent employers", () => {
  it("stops a company name at the end of its sentence", () => {
    expect(values("Software Intern at Razorpay. Built payout dashboards", "company")).toEqual(["Razorpay"]);
    expect(values("Previously an engineer at General Motors. He studied at IIT Delhi", "company")).toEqual(["General Motors"]);
  });

  it("keeps a dotted company name that is one word", () => {
    expect(values("Founding Engineer at Peoplebox.ai (2023)", "company")).toEqual(["Peoplebox.ai"]);
  });

  it("does not read cloud skills as employers", () => {
    expect(values("Skills: TypeScript, AWS, Google Cloud, Docker", "company")).toEqual([]);
    expect(values("Skills: TypeScript, AWS, Google Cloud, Docker", "skill")).toEqual(["TypeScript", "AWS", "GCP", "Docker"]);
  });

  it("does not turn the sample CV's AWS skill into 'worked at Amazon'", () => {
    const cv = "Software Engineering Intern at Razorpay (May 2025 - Jul 2025)\nSkills: TypeScript, React, Node.js, Python, PostgreSQL, Docker, AWS, LLMs";
    expect(values(cv, "company")).toEqual(["Razorpay"]);
  });
});
