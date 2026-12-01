/**
 * A heavy user's space: the "Dana Levi" persona (fixtures/space.ts, 139 notes) plus generated notes up to any size,
 * the way a few years of daily AI use pile up (meetings, books, recipes, errands, kids' school, trips, health, money).
 * Deterministic (seeded PRNG), no LLM. Generated notes live mostly in their own topics and never state a different
 * value for anything the lift dataset asks about, so gold answers stay true at every size.
 */
import type { Db } from "../../../src/db.js";
import type { Principal } from "../../../src/core.js";
import { write } from "../../../src/core.js";
import { remember } from "../../../src/context.js";
import { ALL, TOPICS, supersededBy, seedSpace, type FixtureNote } from "./space.js";

export const EXTRA_TOPICS: Record<string, { title: string; summary: string }> = {
  "reading-list": { title: "Reading list", summary: "Books Dana read, wants to read, and what she thought" },
  "recipes": { title: "Recipes", summary: "Vegetarian and fish recipes the family likes, with tweaks" },
  "ari-daycare": { title: "Ari's daycare", summary: "Daycare events, teachers, supplies and schedules" },
  "kesef-meetings": { title: "Kesef meetings", summary: "Notes and action items from Dana's meetings at Kesef" },
  "home-admin": { title: "Home admin", summary: "Bills, repairs, appliances, building committee and errands" },
  "shopping": { title: "Shopping", summary: "Things bought or to buy, sizes, stores and returns" },
  "learning": { title: "Learning", summary: "Courses, talks and ideas Dana is learning from" },
  "podcasts-media": { title: "Podcasts and shows", summary: "Podcasts, series and films worth remembering" },
  "weekend-plans": { title: "Weekend plans", summary: "Outings, hikes and family weekends around Israel" },
  "gifts": { title: "Gifts", summary: "Gifts given and received, and ideas for other people" },
  "pita-dog": { title: "Pita the dog", summary: "Food, walks, grooming and dog-sitter notes for Pita" },
  "volunteering": { title: "Volunteering", summary: "Mentoring and volunteering commitments" },
  "garden-balcony": { title: "Balcony garden", summary: "Plants, watering and what grows on the balcony" },
  "fitness-other": { title: "Other fitness", summary: "Yoga, swimming and strength work besides running" },
};

// mulberry32: small, fast, deterministic.
function prng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const PEOPLE = ["Shira Avni", "Tomer Katz", "Liat Mor", "Eyal Bar", "Hila Segal", "Amit Weiss", "Rotem Golan", "Nadav Peled", "Keren Azulay", "Ofir Dahan", "Gal Hadad", "Yonit Ben-Haim", "Asaf Levin", "Merav Oz", "Dror Shalev", "Tali Navon"];
const BOOKS = ["Tomorrow, and Tomorrow, and Tomorrow", "The Overstory", "Project Hail Mary", "Klara and the Sun", "Thinking in Systems", "The Mom Test", "Shape Up", "Range", "Four Thousand Weeks", "The Making of Prince of Persia", "A Tale of Love and Darkness", "Pachinko", "Educated", "The Goal", "Inspired", "Atomic Habits"];
const DISHES = ["shakshuka", "lentil soup", "baked sea bream", "mushroom risotto", "sabich bowl", "pumpkin kubbeh", "green tahini pasta", "salmon teriyaki", "majadra", "roasted cauliflower", "fish tacos", "spinach pashtida", "sweet potato curry", "hummus with pine nuts"];
const PLACES = ["Ein Kerem", "Nahal Me'arot", "Caesarea", "Apollonia park", "Ein Hemed", "Zichron Ya'akov", "the Carmel", "Jaffa port", "Park HaYarkon", "Kibbutz Ein Gedi", "Rosh Pina", "Mitzpe Ramon", "Akko old city", "Beit Guvrin"];
const ITEMS = ["air purifier", "rain jacket for Ari", "standing desk mat", "noise-cancelling headphones", "kids' bike helmet", "cast-iron pan", "dog harness", "balcony chairs", "running socks", "school backpack", "electric toothbrush", "water filter", "e-reader", "dehumidifier"];
const STORES = ["Shufersal", "IKEA Rishon", "Home Center", "Amazon", "Ace", "KSP", "Super-Pharm", "Fox Home", "Decathlon", "AliExpress"];
const SHOWS = ["Lenny's podcast", "Hard Fork", "Acquired", "Shtisel", "Fauda", "The Bear", "Severance", "Making Sense", "Planet Money", "Tehran", "Slow Horses"];
const PLANTS = ["basil", "cherry tomatoes", "mint", "lemon thyme", "bougainvillea", "rosemary", "chili peppers", "geraniums", "lavender", "strawberries"];
const SUBJ = ["roadmap review", "pricing sync", "fraud metrics", "KYC vendor call", "design critique", "quarterly planning", "data-platform migration", "support escalation", "partner bank call", "growth experiments review", "hiring debrief", "compliance check-in"];
const HE_DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי"];

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
type Gen = (r: () => number, pick: <T>(xs: T[]) => T, n: () => number) => { topic: string; kind: string; text: string };
const TEMPLATES: Gen[] = [
  (r, pick, n) => ({ topic: "reading-list", kind: "note", text: `Finished '${pick(BOOKS)}' (${n() % 5 + 1}/5); ${pick(["worth re-reading the middle part", "too long but good ideas on focus", "recommend to the squad", "slow start, great ending", "lent it to " + pick(PEOPLE)])}.` }),
  (r, pick) => ({ topic: "reading-list", kind: "note", text: `Want to read '${pick(BOOKS)}' after ${pick(PEOPLE)} recommended it${r() < 0.5 ? " at lunch" : ""}.` }),
  (r, pick, n) => ({ topic: "recipes", kind: "note", text: `${cap(pick(DISHES))} tweak: ${pick(["less salt", "double the garlic", "add smoked paprika", "bake 10 min longer", "use oat cream", "swap feta for tofu"])}; serves ${n() % 4 + 2}.` }),
  (r, pick) => ({ topic: "recipes", kind: "fact", text: `מתכון ${pick(["שקשוקה", "מרק עדשים", "דג בתנור", "פשטידת תרד", "מג'דרה", "קובה דלעת"])}: ${pick(["פחות שמן", "להוסיף כמון", "לאפות על 200 מעלות", "להגיש עם טחינה ירוקה"])}.` }),
  (r, pick, n) => ({ topic: "ari-daycare", kind: "fact", text: `Daycare ${pick(["pyjama day", "parents' morning", "Tu BiShvat planting", "Purim costume parade", "summer party", "photo day"])} on ${String(n() % 28 + 1).padStart(2, "0")}/${String(n() % 12 + 1).padStart(2, "0")}; bring ${pick(["spare clothes", "a costume", "fruit for 15 kids", "a family photo", "a labelled water bottle"])}.` }),
  (r, pick) => ({ topic: "ari-daycare", kind: "note", text: `הגננת ${pick(["מורן", "רחלי", "סיגל", "אורית"])} ביקשה ${pick(["חיתולים", "מגבונים", "בגדים להחלפה", "כובע שמש", "תמונה משפחתית"])} עד יום ${pick(HE_DAYS)}.` }),
  (r, pick, n) => ({ topic: "kesef-meetings", kind: "note", text: `${cap(pick(SUBJ))} with ${pick(PEOPLE)}: action item for Dana to ${pick(["send the follow-up deck", "draft the one-pager", "review the funnel numbers", "set up a sync with legal", "share the experiment results", "write the decision log"])} by ${String(n() % 28 + 1).padStart(2, "0")}/${String(n() % 12 + 1).padStart(2, "0")}.` }),
  (r, pick, n) => ({ topic: "kesef-meetings", kind: "decision", text: `Agreed in the ${pick(SUBJ)} to ${pick(["drop the referral banner test", "move the dashboard to Looker", "add a weekly bug triage", "pause the email nudges", "run a two-week spike", "split the backlog by platform"])} (ticket KES-${1000 + n() % 9000}).` }),
  (r, pick) => ({ topic: "kesef-meetings", kind: "note", text: `פגישה עם ${pick(PEOPLE)} על ${pick(["מדדי הונאה", "תמחור", "גיוס", "תכנון רבעוני", "ספק KYC"])}: לחזור עם ${pick(["נתונים", "הצעה", "טיוטה", "לו\"ז"])} בשבוע הבא.` }),
  (r, pick, n) => ({ topic: "home-admin", kind: "fact", text: `${pick(["Electricity", "Water", "Arnona", "Internet", "Gas", "Building committee"])} bill for ${pick(["Jan", "Mar", "May", "Jul", "Sep", "Nov"])}: ${n() % 900 + 120} ILS, paid by ${pick(["standing order", "credit card", "bank transfer"])}.` }),
  (r, pick, n) => ({ topic: "home-admin", kind: "note", text: `${pick(["Plumber", "Electrician", "AC technician", "Locksmith", "Handyman"])} ${pick(PEOPLE).split(" ")[0]} fixed the ${pick(["kitchen tap", "boiler timer", "bedroom AC", "front door lock", "balcony drain"])} for ${n() % 600 + 150} ILS; number 05${n() % 9}-${1000000 + n() % 8999999}.` }),
  (r, pick) => ({ topic: "home-admin", kind: "note", text: `ועד הבית: ${pick(["ניקיון חדר מדרגות", "תיקון המעלית", "צביעת הלובי", "החלפת תאורה בחניה"])} ב${pick(["ינואר", "מרץ", "יוני", "ספטמבר"])}, תשלום ${pick(["150", "220", "300"])} ש"ח.` }),
  (r, pick, n) => ({ topic: "shopping", kind: "note", text: `Bought a ${pick(ITEMS)} at ${pick(STORES)} for ${n() % 900 + 40} ILS; ${pick(["return window 14 days", "keep the receipt in Drive", "warranty 2 years", "size runs small", "arrives next week"])}.` }),
  (r, pick) => ({ topic: "shopping", kind: "note", text: `To buy: ${pick(ITEMS)} and ${pick(ITEMS)}; compare ${pick(STORES)} with ${pick(STORES)} first.` }),
  (r, pick) => ({ topic: "shopping", kind: "fact", text: `לקנות ב${pick(["שופרסל", "סופר-פארם", "איקאה"])}: ${pick(["טחינה", "שקיות אשפה", "סוללות", "קרם הגנה", "מגבות"])} ו${pick(["פסטה", "קפסולות", "נייר טואלט", "חטיפים לארי"])}.` }),
  (r, pick) => ({ topic: "learning", kind: "note", text: `Takeaway from ${pick(["a Reforge module", "Mind the Product talk", "a Lenny's post", "an internal brown-bag", "a Coursera lecture"])} on ${pick(["pricing pages", "activation loops", "north-star metrics", "opportunity trees", "jobs to be done", "experiment velocity"])}: ${pick(["test one variable at a time", "start from the user's job, not the feature", "segment before you average", "write the decision before the data"])}.` }),
  (r, pick, n) => ({ topic: "learning", kind: "note", text: `Signed up for ${pick(["SQL for PMs", "Hebrew copywriting", "Figma advanced", "Python basics", "negotiation workshop"])}, ${n() % 6 + 2} sessions on ${pick(["Sunday", "Monday", "Wednesday"])} evenings.` }),
  (r, pick) => ({ topic: "podcasts-media", kind: "note", text: `${pick(SHOWS)}: ${pick(["great episode on bundling", "the finale was weak", "skip season 2", "watch with Yoav", "episode on Stripe's early days", "recommend to Noga"])}.` }),
  (r, pick) => ({ topic: "podcasts-media", kind: "note", text: `לראות את ${pick(["שטיסל", "פאודה", "טהרן", "קופה ראשית", "עבודה ערבית"])} ${pick(["עם יואב", "בסופ\"ש", "אחרי שארי נרדם"])}.` }),
  (r, pick, n) => ({ topic: "weekend-plans", kind: "note", text: `${pick(PLACES)} with Ari: ${pick(["stroller-friendly path", "bring water and hats", "parking fills by 09:00", "good picnic spot by the stream", "closed on Saturdays in winter"])}; ${n() % 3 + 1}h drive round trip.` }),
  (r, pick) => ({ topic: "weekend-plans", kind: "note", text: `טיול ל${pick(["עין כרם", "קיסריה", "זכרון יעקב", "ראש פינה", "מצפה רמון", "עכו"])} ${pick(["עם ההורים", "עם נוגה והילדים", "רק אנחנו", "עם חברים מהקבוצה"])}; ${pick(["להזמין מקום", "לקחת כלב", "לבדוק מזג אוויר"])}.` }),
  (r, pick, n) => ({ topic: "gifts", kind: "note", text: `Gave ${pick(PEOPLE)} ${pick(["a cookbook", "a plant", "a wine set", "a voucher", "a framed print", "earrings"])} for ${pick(["a new job", "a housewarming", "a birthday", "a new baby", "a farewell"])}; budget ${n() % 300 + 80} ILS.` }),
  (r, pick, n) => ({ topic: "pita-dog", kind: "fact", text: `Pita ${pick(["ate", "skipped", "loved", "threw up after"])} ${pick(["the new salmon kibble", "a chew stick", "carrot slices", "the dental treat"])}; ${pick(["walk", "groomer", "dog park"])} on ${pick(["Sunday", "Tuesday", "Friday"])} at ${String(n() % 12 + 7).padStart(2, "0")}:00.` }),
  (r, pick) => ({ topic: "pita-dog", kind: "note", text: `פיטה ${pick(["צריכה מספרה", "טיילה בפארק", "קיבלה צעצוע חדש", "פחדה מהזיקוקים"])}; ${pick(["להזמין תור", "לקנות שקיות", "לבדוק קרציות"])}.` }),
  (r, pick, n) => ({ topic: "volunteering", kind: "note", text: `Mentoring session ${n() % 20 + 1} with ${pick(PEOPLE)} (${pick(["Women in Product", "Kav Mashve", "university alumni"])}): ${pick(["CV review", "mock interview", "career switch to product", "first PM role", "salary negotiation"])}.` }),
  (r, pick) => ({ topic: "garden-balcony", kind: "note", text: `${cap(pick(PLANTS))}: ${pick(["water every second day", "moved to the shady corner", "aphids, sprayed with soap water", "first harvest", "repotted into a bigger pot", "needs fertiliser monthly"])}.` }),
  (r, pick, n) => ({ topic: "fitness-other", kind: "note", text: `${pick(["Yoga", "Swimming", "Pilates", "Strength"])} at ${pick(["Gordon pool", "the studio on Shenkin", "home", "the gym at work"])}: ${n() % 50 + 20} min, ${pick(["felt great", "hips tight", "focus on core", "new instructor", "skipped the last set"])}.` }),
  (r, pick, n) => ({ topic: "kesef-work", kind: "note", text: `Weekly metrics note: ${pick(["NPS", "support tickets", "app rating", "crash-free sessions", "weekly actives"])} ${pick(["up", "down", "flat"])} ${n() % 9 + 1}% week over week.` }),
  (r, pick) => ({ topic: "friends-and-people", kind: "note", text: `Caught up with ${pick(PEOPLE)} over ${pick(["coffee", "lunch", "a walk", "a call"])}; ${pick(["she's moving to Haifa", "he started at a fintech", "they're expecting in spring", "planning a reunion", "asked for an intro to Michal"])}.` }),
  (r, pick, n) => ({ topic: "finances-taxes", kind: "note", text: `${pick(["Card", "Bank", "Pension", "Kids' savings"])} statement for ${pick(["Q1", "Q2", "Q3", "Q4"])}: ${pick(["no surprises", "duplicate charge to dispute", "fees went up", "check the FX rate"])} (${n() % 5000 + 200} ILS).` }),
  (r, pick, n) => ({ topic: "running-training", kind: "result", text: `Easy run ${n() % 10 + 5} km at ${5 + (n() % 2)}:${String(n() % 60).padStart(2, "0")}/km in ${pick(["Yarkon Park", "the port", "Ramat Aviv"])}; ${pick(["felt fresh", "humid", "legs heavy", "with the club"])}.` }),
  (r, pick, n) => ({ topic: "family-health", kind: "note", text: `${pick(["Ari", "Yoav", "Dana"])}: ${pick(["dentist check-up", "eye test", "flu shot", "routine blood test", "physio follow-up"])} ${pick(["booked", "done", "rescheduled"])} for ${String(n() % 28 + 1).padStart(2, "0")}/${String(n() % 12 + 1).padStart(2, "0")}.` }),
];

/** `count` generated notes (keys g-0…), dated from 2023-01 to 2026-11, deterministic for a given seed. */
export function generatedNotes(count: number, seed = 7): FixtureNote[] {
  const r = prng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const n = () => Math.floor(r() * 100000);
  const start = Date.parse("2023-01-01"), span = Date.parse("2026-11-20") - start;
  const out: FixtureNote[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < count && i < count * 20; i++) {
    const g = pick(TEMPLATES)(r, pick, n);
    if (seen.has(g.text)) continue;
    seen.add(g.text);
    const at = new Date(start + r() * span).toISOString().slice(0, 10);
    out.push({ key: `g-${out.length}`, topic: g.topic, kind: g.kind, at, text: g.text, evidence: g.text.slice(0, 40) });
  }
  return out;
}

/** Seed the persona, then the generated notes, oldest first. Returns the notes actually saved (Spaces skips duplicates). */
export async function seedLargeSpace(db: Db, p: Principal, total: number): Promise<{ notes: FixtureNote[]; warnings: string[] }> {
  const { warnings } = await seedSpace(db, p);
  for (const [slug, t] of Object.entries(EXTRA_TOPICS)) {
    const res: any = await db.transaction((tx) => write(tx, p, { stance: "confirmed", shape: "overview", confirm_create: true,
      create_topic: { title: t.title, slug, summary: t.summary, confirm: true },
      fields: { title: t.title, summary: t.summary, body: `# ${t.title}\n\n${t.summary}.\n\n## Current state\n\n## Open questions\n` } }));
    if (res.error) throw new Error(`seed topic ${slug}: ${res.error}`);
  }
  const extra = generatedNotes(Math.max(0, total - ALL.length)).sort((a, b) => a.at.localeCompare(b.at));
  const saved: FixtureNote[] = [];
  for (const g of extra) {
    const res: any = await db.transaction((tx) => remember(tx, p, { note: g.text, topic: g.topic!, kind: g.kind, stance: "confirmed", at: g.at }));
    if (res.error || (res.status && res.status !== "saved")) warnings.push(`${g.key}: ${res.error ?? res.status}`); else saved.push(g);
  }
  return { notes: [...ALL, ...saved], warnings };
}

/**
 * The whole memory as someone would paste it into a prompt: every current note, newest first, one line each, plus
 * artifacts in full. Superseded notes are left out (a generous paste: a raw chat history would be far longer).
 */
export function pasteAll(notes: FixtureNote[]): string {
  const topicTitle = (s: string | null) => (s ? (TOPICS[s] ?? EXTRA_TOPICS[s])?.title ?? s : "Profile");
  return notes.filter((x) => !supersededBy.has(x.key))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((x) => x.via === "artifact" ? `- ${x.at} · ${topicTitle(x.topic)} · ${(x as any).title}:\n${(x as any).body.trim()}` : `- ${x.at} · ${topicTitle(x.topic)} · ${x.text}`)
    .join("\n");
}
