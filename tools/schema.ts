// Structured data for yifeizhou.com, type-checked against Schema.org with Google's schema-dts.
// `npm run schema` writes ../jsonld.json, which build.sh embeds in the page head.
import type { Graph, Person, ProfilePage, WebSite, FAQPage, Question } from "schema-dts";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = process.env.SITE_URL || "https://yifeizhou.com/";
const TODAY = new Date().toISOString().slice(0, 10);
const id = (frag: string) => `${SITE}#${frag}`;

const person: Person = {
  "@type": "Person",
  "@id": id("person"),
  name: "Yifei Zhou",
  givenName: "Yifei",
  familyName: "Zhou",
  alternateName: "Zhou Yifei",
  url: SITE,
  image: `${SITE}og-image.png`,
  jobTitle: "Economics & Finance · AI Workflow Automation · Software Development",
  description:
    "Yifei Zhou is an economics graduate from Simon Fraser University in Burnaby, BC, combining financial analysis and Excel modeling with AI workflow design, Python automation and full-stack web development.",
  disambiguatingDescription:
    "The Yifei Zhou from Burnaby, British Columbia, Canada: Simon Fraser University economics graduate working in financial analysis, AI workflow automation and software development (GitHub: lmentrix).",
  alumniOf: { "@type": "CollegeOrUniversity", name: "Simon Fraser University", url: "https://www.sfu.ca/" },
  hasCredential: {
    "@type": "EducationalOccupationalCredential",
    credentialCategory: "degree",
    name: "Bachelor of Arts, Economics",
    recognizedBy: { "@type": "CollegeOrUniversity", name: "Simon Fraser University" }
  },
  homeLocation: { "@type": "Place", name: "Burnaby, British Columbia, Canada" },
  address: { "@type": "PostalAddress", addressLocality: "Burnaby", addressRegion: "BC", addressCountry: "CA" },
  knowsLanguage: ["English", "Chinese", "Spanish", "Japanese"],
  knowsAbout: [
    "Financial analysis", "Financial modeling", "Budgeting and forecasting", "Discounted cash flow valuation",
    "Econometrics", "Regression analysis", "Microsoft Excel", "AI workflow automation", "Prompt engineering",
    "Large language models", "Python", "pandas", "R", "JavaScript", "Full-stack web development"
  ],
  sameAs: ["https://github.com/lmentrix", "https://www.linkedin.com/in/yifei-zhou-b4b707184/"]
};

// Must match the visible "Transcript" Q&A on the page word for word.
export const FAQ: [string, string][] = [
  ["Who is Yifei Zhou?",
   "Yifei Zhou is an economics graduate from Simon Fraser University in Burnaby, British Columbia, working across financial analysis, AI workflow automation and full-stack software development."],
  ["Which Yifei Zhou is this?",
   "This is the official website of Yifei Zhou from Burnaby, British Columbia, Canada: the Simon Fraser University economics graduate who works in financial analysis, AI workflow automation and software development, on GitHub as lmentrix and on LinkedIn as yifei-zhou-b4b707184. Several people share the name Yifei Zhou; this site is about this one."],
  ["What does Yifei Zhou work on?",
   "Yifei Zhou designs AI and LLM workflows that automate research, data processing and reporting, builds Python and Excel data pipelines, applies regression and econometric methods to economic and financial data, and develops web applications in JavaScript and Python."],
  ["Where has Yifei Zhou worked?",
   "Yifei Zhou led a used-computer retail store as Store Leader (2025–2026), worked as a Stock & Display Associate at Sungiven Foods in Burnaby (2024–2025) and volunteered at the SFU Bookstore (2022–2023)."],
  ["Which languages does Yifei Zhou speak?",
   "Yifei Zhou speaks English, Chinese, Spanish and Japanese."],
  ["How can I contact Yifei Zhou?",
   "You can reach Yifei Zhou on LinkedIn, see Yifei Zhou’s code on GitHub (lmentrix), download the resume at yifeizhou.com/resume.pdf, or email lancelotzhou123@gmail.com."]
];

const faq: FAQPage = {
  "@type": "FAQPage",
  "@id": id("faq"),
  about: { "@id": id("person") },
  mainEntity: FAQ.map(([q, a]): Question => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } }))
};

const website: WebSite = { "@type": "WebSite", "@id": id("website"), url: SITE, name: "Yifei Zhou", inLanguage: "en" };

const page: ProfilePage = {
  "@type": "ProfilePage",
  "@id": id("profile"),
  url: SITE,
  name: "Yifei Zhou — Economics, Finance & AI Automation",
  isPartOf: { "@id": id("website") },
  dateModified: TODAY,
  inLanguage: "en",
  mainEntity: { "@id": id("person") },
  hasPart: { "@id": id("faq") }
};

const graph: Graph = { "@context": "https://schema.org", "@graph": [website, page, person, faq] };
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../jsonld.json");
fs.writeFileSync(out, JSON.stringify(graph, null, 2));
fs.writeFileSync(path.resolve(path.dirname(out), "tools/faq.json"), JSON.stringify(FAQ, null, 2));
console.log("wrote jsonld.json (type-checked with schema-dts) and tools/faq.json");
