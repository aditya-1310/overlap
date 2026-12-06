// Dictionaries used to turn free text (a CV, a founder bio) into canonical facts.
// Each alias is a regex source. Entries marked caseSensitive are common English words
// in lower case (Meta, Slice, Go) and only count when capitalised as a name.

export interface DictEntry {
  canonical: string;
  aliases: string[];
  caseSensitive?: boolean;
}

const iit = (city: string, abbr: string, ...alt: string[]): DictEntry => {
  const cities = [city, ...alt].join("|");
  return {
    canonical: `IIT ${city}`,
    aliases: [`IIT[\\s-]?(?:${cities}|${abbr})`, `Indian Institute of Technology[,\\s(-]+(?:${cities})`],
  };
};

export const INSTITUTIONS: DictEntry[] = [
  iit("Bombay", "B", "Mumbai"),
  iit("Delhi", "D"),
  iit("Madras", "M", "Chennai"),
  iit("Kanpur", "K"),
  iit("Kharagpur", "KGP"),
  iit("Roorkee", "R"),
  iit("Guwahati", "G"),
  iit("Hyderabad", "H"),
  iit("BHU", "BHU", "Varanasi"),
  iit("Indore", "I"),
  { canonical: "IIT Dhanbad", aliases: ["IIT[\\s-]?\\(?ISM\\)?", "IIT[\\s-]?Dhanbad", "Indian School of Mines"] },
  { canonical: "BITS Pilani", aliases: ["BITS[\\s,-]*Pilani", "Birla Institute of Technology (?:and|&) Science,?\\s*Pilani", "\\bBITS\\b(?![\\s,-]*(?:Goa|Hyderabad))"] },
  { canonical: "BITS Goa", aliases: ["BITS[\\s,-]*(?:Pilani[\\s,-]*)?Goa"] },
  { canonical: "BITS Hyderabad", aliases: ["BITS[\\s,-]*(?:Pilani[\\s,-]*)?Hyderabad"] },
  { canonical: "NIT Trichy", aliases: ["NIT[\\s-]?(?:Trichy|Tiruchirappalli)", "National Institute of Technology,?\\s*(?:Trichy|Tiruchirappalli)"] },
  { canonical: "NIT Surathkal", aliases: ["NIT[\\s-]?(?:Surathkal|Karnataka|K)\\b", "National Institute of Technology,?\\s*(?:Karnataka|Surathkal)"] },
  { canonical: "NIT Warangal", aliases: ["NIT[\\s-]?Warangal", "National Institute of Technology,?\\s*Warangal"] },
  { canonical: "NIT Calicut", aliases: ["NIT[\\s-]?Calicut", "National Institute of Technology,?\\s*Calicut"] },
  { canonical: "IIIT Hyderabad", aliases: ["IIIT[\\s-]?(?:Hyderabad|H)\\b", "International Institute of Information Technology,?\\s*Hyderabad"] },
  { canonical: "IIIT Delhi", aliases: ["IIIT[\\s-]?(?:Delhi|D)\\b", "Indraprastha Institute of Information Technology"] },
  { canonical: "IIIT Bangalore", aliases: ["IIIT[\\s-]?(?:Bangalore|Bengaluru|B)\\b", "International Institute of Information Technology,?\\s*(?:Bangalore|Bengaluru)"] },
  { canonical: "IIIT Allahabad", aliases: ["IIIT[\\s-]?(?:Allahabad|A)\\b", "Indian Institute of Information Technology,?\\s*Allahabad"] },
  { canonical: "IIM Ahmedabad", aliases: ["IIM[\\s-]?(?:Ahmedabad|A)\\b", "Indian Institute of Management,?\\s*Ahmedabad"] },
  { canonical: "IIM Bangalore", aliases: ["IIM[\\s-]?(?:Bangalore|Bengaluru|B)\\b", "Indian Institute of Management,?\\s*(?:Bangalore|Bengaluru)"] },
  { canonical: "IIM Calcutta", aliases: ["IIM[\\s-]?(?:Calcutta|Kolkata|C)\\b", "Indian Institute of Management,?\\s*(?:Calcutta|Kolkata)"] },
  { canonical: "IIM Lucknow", aliases: ["IIM[\\s-]?(?:Lucknow|L)\\b", "Indian Institute of Management,?\\s*Lucknow"] },
  { canonical: "IISc Bangalore", aliases: ["IISc", "Indian Institute of Science"] },
  { canonical: "ISB", aliases: ["\\bISB\\b", "Indian School of Business"] },
  { canonical: "DTU", aliases: ["\\bDTU\\b", "Delhi Technological University", "Delhi College of Engineering", "\\bDCE\\b"] },
  { canonical: "NSUT", aliases: ["\\bNSUT\\b", "\\bNSIT\\b", "Netaji Subhas (?:University|Institute) of Technology"] },
  { canonical: "VIT Vellore", aliases: ["\\bVIT\\b(?:[\\s,-]*Vellore)?", "Vellore Institute of Technology"] },
  { canonical: "Manipal Institute of Technology", aliases: ["Manipal Institute of Technology", "MIT[\\s,-]+Manipal", "Manipal University"] },
  { canonical: "COEP", aliases: ["\\bCOEP\\b", "College of Engineering,?\\s*Pune"] },
  { canonical: "VJTI", aliases: ["\\bVJTI\\b", "Veermata Jijabai Technological Institute"] },
  { canonical: "Jadavpur University", aliases: ["Jadavpur University"] },
  { canonical: "Delhi University", aliases: ["Delhi University", "University of Delhi"] },
  { canonical: "Anna University", aliases: ["Anna University"] },
  { canonical: "SRM University", aliases: ["\\bSRM\\b(?:\\s+(?:University|Institute))?"] },
  { canonical: "Stanford University", aliases: ["Stanford"] },
  { canonical: "MIT", aliases: ["Massachusetts Institute of Technology"] },
  { canonical: "Harvard University", aliases: ["Harvard"] },
  { canonical: "UC Berkeley", aliases: ["UC Berkeley", "University of California,?\\s*Berkeley", "\\bBerkeley\\b"] },
  { canonical: "Carnegie Mellon University", aliases: ["Carnegie Mellon", "\\bCMU\\b"] },
  { canonical: "Wharton", aliases: ["Wharton", "University of Pennsylvania", "\\bUPenn\\b"] },
  { canonical: "Columbia University", aliases: ["Columbia University"] },
  { canonical: "University of Oxford", aliases: ["Oxford University", "University of Oxford"] },
  { canonical: "University of Cambridge", aliases: ["Cambridge University", "University of Cambridge"] },
  { canonical: "NUS", aliases: ["\\bNUS\\b", "National University of Singapore"] },
];

const co = (canonical: string, ...aliases: string[]): DictEntry => ({
  canonical,
  aliases: [canonical.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ...aliases],
});
const coCs = (canonical: string, ...aliases: string[]): DictEntry => ({ ...co(canonical, ...aliases), caseSensitive: true });

export const COMPANIES: DictEntry[] = [
  co("Zomato"), co("Swiggy"), co("Flipkart"), co("Amazon", "AWS"), co("Google", "Alphabet"), co("Microsoft"),
  coCs("Meta", "Facebook"), coCs("Apple"), co("Uber"), coCs("Ola"), co("Ola Electric"), co("Razorpay"), co("Paytm"),
  co("PhonePe"), coCs("CRED"), co("Zerodha"), co("Groww"), co("Meesho"), co("Myntra"), co("Nykaa"), co("Freshworks"),
  co("Zoho"), co("InMobi"), co("Dunzo"), co("Unacademy"), co("BYJU'S", "BYJUS", "Byju's"), co("Vedantu"),
  co("Atlassian"), co("BrowserStack"), co("Postman"), co("Tata 1mg", "1mg"), co("Practo"), co("PharmEasy"),
  co("Cars24"), co("OYO", "Oyo Rooms"), co("MakeMyTrip"), co("Goldman Sachs"), co("Morgan Stanley"),
  co("JPMorgan", "J\\.?P\\.? Morgan"), co("McKinsey"), co("BCG", "Boston Consulting Group"), coCs("Bain"),
  co("Deloitte"), co("Accenture"), co("Infosys"), co("TCS", "Tata Consultancy Services"), co("Wipro"),
  co("HCL"), co("Adobe"), co("Salesforce"), coCs("Oracle"), co("IBM"), co("Intel"), co("Qualcomm"), co("Nvidia"),
  co("Walmart"), co("Samsung"), co("ShareChat"), co("Dream11"), co("Udaan"), co("Delhivery"), co("Lenskart"),
  co("Urban Company", "UrbanClap"), co("Juspay"), coCs("Setu"), co("Khatabook"), coCs("Slice"), coCs("Jupiter"),
  co("InCred"), co("BharatPe"), co("Pine Labs"), co("Instamojo"), co("Hasura"), co("Chargebee"), co("Druva"),
  co("Sprinklr"), co("Innovaccer"), co("Directi"), co("Media.net"), co("Rubrik"), co("Nutanix"), co("Cisco"),
  co("VMware"), co("LinkedIn"), coCs("Twitter"), co("Stripe"), co("Airbnb"), co("Ather Energy", "Ather"),
  co("Rapido"), co("Zepto"), co("Blinkit", "Grofers"), co("Licious"), co("upGrad"), co("Physics Wallah", "PhysicsWallah"),
  co("Ninjacart"), co("Spinny"), co("Acko"), co("PolicyBazaar"), co("CureFit", "cult\\.fit"), co("Swiggy Instamart"),
];

const sk = (canonical: string, ...aliases: string[]): DictEntry => ({
  canonical,
  aliases: [canonical.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ...aliases],
});
const skCs = (canonical: string, ...aliases: string[]): DictEntry => ({ ...sk(canonical, ...aliases), caseSensitive: true });

export const SKILLS: DictEntry[] = [
  sk("JavaScript", "(?<!\\.)\\bJS\\b"), sk("TypeScript"), sk("React", "React\\.?js"), sk("Next.js", "NextJS"),
  sk("Node.js", "NodeJS", "Node\\.js"), sk("Express", "Express\\.?js"), sk("Python"), sk("Django"), sk("Flask"),
  sk("FastAPI"), sk("Java(?!Script)"), sk("Spring Boot", "Spring"), sk("Kotlin"), sk("Swift(?!UI)", "SwiftUI"),
  sk("Flutter"), sk("React Native"), sk("Rust"), sk("C\\+\\+", "\\bCPP\\b"), sk("C#"), sk("Ruby on Rails", "Rails"),
  sk("PHP"), sk("SQL(?![a-z])"), sk("PostgreSQL", "Postgres"), sk("MySQL"), sk("MongoDB", "Mongo"), sk("Redis"),
  sk("GraphQL"), sk("Docker"), sk("Kubernetes", "\\bK8s\\b"), sk("AWS", "Amazon Web Services"), sk("GCP", "Google Cloud"),
  sk("Azure"), sk("Terraform"), sk("Linux"), sk("TensorFlow"), sk("PyTorch"), sk("Machine Learning"), skCs("ML"),
  sk("Deep Learning"), sk("NLP", "Natural Language Processing"), sk("LLMs", "\\bLLM\\b", "Large Language Models?"),
  sk("Computer Vision"), sk("Data Science"), sk("Pandas"), sk("Spark", "Apache Spark"), sk("Kafka"), sk("Figma"),
  sk("Tailwind", "TailwindCSS"), sk("HTML"), sk("CSS"), sk("Solidity"), sk("Android"), sk("iOS"), sk("Tableau"),
  sk("Power BI"), sk("Product Management"), { canonical: "Go", aliases: ["Golang"] },
].map((e) => {
  // Fix the canonical names for entries whose canonical was written as a regex.
  const fixes: Record<string, string> = { "Java(?!Script)": "Java", "Swift(?!UI)": "Swift", "C\\+\\+": "C++", "SQL(?![a-z])": "SQL" };
  return fixes[e.canonical] ? { ...e, canonical: fixes[e.canonical]!, aliases: [e.canonical, ...e.aliases.slice(1)] } : e;
});
