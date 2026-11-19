/**
 * Synthetic persona "Dana Levi" (never real user data): Tel Aviv, bilingual He/En, product lead at the
 * fintech "Kesef", partner Yoav, son Ari (born 2025-03-02), dog Pita. Notes are seeded the way agents
 * create data: `remember` (topic + kind + back-dated `at`) and `write` (topic overviews, artifacts).
 * Each note has a stable key and a distinctive `evidence` substring (or /regex/) that must be visible
 * in tool output for the note to count as retrieved. `supersedes` marks the older note it replaces.
 */
import type { Db } from "../../../src/db.js";
import type { Principal } from "../../../src/core.js";
import { write } from "../../../src/core.js";
import { remember } from "../../../src/context.js";

export interface FixtureNote {
  key: string; topic: string | null; kind: string; at: string; text: string; evidence: string;
  supersedes?: string; via?: "remember" | "artifact"; title?: string;
}

export const TOPICS: Record<string, { title: string; summary: string }> = {
  "kesef-work": { title: "Kesef work", summary: "Dana's job as Product Lead at Kesef: squad, launches, OKRs, stakeholders" },
  "job-search": { title: "Job search", summary: "Quietly exploring Director of Product roles outside Kesef" },
  "home-renovation": { title: "Home renovation", summary: "Kitchen + guest bathroom + balcony renovation of the apartment" },
  "japan-trip": { title: "Japan trip", summary: "Family trip to Japan: flights, hotels, itinerary, logistics" },
  "family-health": { title: "Family health", summary: "Doctors, allergies, vaccines and health notes for Dana, Yoav, Ari and Pita" },
  "finances-taxes": { title: "Finances and taxes", summary: "Accounts, mortgage, pension, tax reports, family budget" },
  "side-project-app": { title: "Side project app", summary: "Evening side project: a Hebrew-first habit tracker app" },
  "running-training": { title: "Running training", summary: "Races, training plan, gear and injuries" },
  "car": { title: "Car", summary: "The family car: insurance, service, charging, future plans" },
  "friends-and-people": { title: "Friends and people", summary: "Family, friends, helpers and important people in Dana's life" },
};

type Row = [key: string, at: string, kind: string, text: string, evidence: string, supersedes?: string];
const rows = (topic: string | null, rs: Row[]): FixtureNote[] =>
  rs.map(([key, at, kind, text, evidence, supersedes]) => ({ key, topic, kind, at, text, evidence, ...(supersedes ? { supersedes } : {}) }));

export const NOTES: FixtureNote[] = [
  ...rows(null, [ // profile preferences (no topic -> profile)
    ["p-aisle", "2025-12-10", "preference", "Dana prefers an aisle seat on flights so she can get up with Ari.", "aisle seat"],
    ["p-coffee", "2025-12-18", "preference", "Dana drinks oat-milk flat whites, no sugar.", "oat-milk flat white"],
    ["p-reply-lang", "2026-01-05", "preference", "דנה מעדיפה לקבל תשובות בעברית כשהיא כותבת בעברית, ובאנגלית כשהיא כותבת באנגלית.", "תשובות בעברית"],
    ["p-concise", "2026-01-20", "preference", "Prefers concise answers with bullet points and no long intros.", "bullet points"],
    ["p-meetings", "2026-02-02", "preference", "No meetings before 10:00 — Dana does daycare drop-off for Ari.", "No meetings before 10:00"],
    ["p-vegetarian", "2026-02-15", "preference", "Dana is vegetarian but eats fish occasionally.", "vegetarian"],
    ["p-email-tone", "2026-03-01", "preference", "Work emails should be warm but direct and signed off with 'Thanks, Dana'.", "Thanks, Dana"],
    ["p-calendar", "2026-03-22", "preference", "דנה משתמשת ב-Google Calendar ולא ב-Outlook לתכנון אישי.", "Google Calendar"],
    ["p-airline", "2026-04-10", "preference", "Preferred airline is El Al; Dana collects Matmid frequent-flyer points.", "Matmid"],
    ["p-hotel", "2026-05-05", "preference", "Likes small boutique hotels over big chains; always needs a crib for Ari.", "boutique hotels"],
    ["p-time-format", "2026-06-12", "preference", "Use 24-hour time and DD/MM dates when writing for Dana.", "24-hour time"],
    ["p-window", "2026-09-02", "preference", "Seat change: Dana now wants a window seat on long flights because she sleeps the whole way.", "window seat", "p-aisle"],
  ]),
  ...rows("kesef-work", [
    ["k-role", "2025-12-05", "fact", "Dana is Product Lead for Payments at Kesef and reports to Michal Ben-David (VP Product).", "Michal Ben-David"],
    ["k-offsite", "2025-12-20", "fact", "אוף-סייט של צוות המוצר באילת ב-12-14 בינואר 2026.", "באילת"],
    ["k-team", "2026-01-08", "fact", "Dana's squad: Omer Tal (tech lead), Noa Friedman (designer), Yuval Kaplan (data analyst).", "Yuval Kaplan"],
    ["k-okr", "2026-01-15", "decision", "H1 2026 OKR: raise card activation rate from 41% to 55%.", "41% to 55%"],
    ["k-q3-launch", "2026-02-10", "decision", "The Q3 launch is Kesef Split (bill splitting in the app), target launch date 2026-09-15.", "2026-09-15"],
    ["k-vendor", "2026-03-03", "decision", "Chose Tranzila as the payment processor for Kesef Split rather than Stripe.", "Tranzila as the payment processor"],
    ["k-1on1", "2026-03-10", "fact", "Weekly one-on-one with Michal is on Tuesdays at 11:30.", "Tuesdays at 11:30"],
    ["k-tools", "2026-03-28", "fact", "Kesef moved from Jira to Linear for all product planning in March 2026.", "Linear"],
    ["k-competitor", "2026-05-20", "fact", "Main competitors for Split: PayBox (Discount Bank) and Bit, which added splitting in May 2026.", "PayBox"],
    ["k-vendor-2", "2026-06-02", "decision", "Reversal: Split goes with Stripe after all, because Tranzila cannot do recurring split payouts.", "Stripe after all", "k-vendor"],
    ["k-metric", "2026-06-25", "result", "שיעור ההמרה של Kesef Split בבטא: 18% מהמשתמשים פיצלו חשבון בשבוע הראשון.", "18% מהמשתמשים"],
    ["k-hiring", "2026-07-01", "fact", "Opened a req for a senior PM in the Lending squad; Dana is the hiring manager.", "Lending squad"],
    ["k-launch-moved", "2026-08-01", "decision", "Split launch postponed to 2026-10-06 due to the Bank of Israel compliance review.", "2026-10-06", "k-q3-launch"],
    ["k-pricing", "2026-08-14", "decision", "Split is free for users; Kesef earns a 0.4% interchange share from merchants.", "0.4% interchange"],
    ["k-review", "2026-09-10", "result", "Mid-year review: 'exceeds expectations'; promotion to Director discussed for Q1 2027.", "exceeds expectations"],
    ["k-board", "2026-10-28", "fact", "מצגת לדירקטוריון על Split ב-20 בנובמבר 2026.", "לדירקטוריון"],
  ]),
  ...rows("job-search", [
    ["j-start", "2026-01-12", "decision", "Exploring roles outside Kesef: wants a Director of Product title, minimum 48k ILS/month gross.", "48k ILS"],
    ["j-reference", "2026-02-03", "fact", "Former manager Gil Peretz (from Pepper) agreed to be a reference.", "Gil Peretz"],
    ["j-hybrid", "2026-02-25", "preference", "דנה לא מוכנה לעבודה עם יותר מיומיים במשרד בשבוע.", "יומיים במשרד"],
    ["j-wix", "2026-04-07", "fact", "Interviewing at Wix for Director of Product, Payments; recruiter is Tamar Golan.", "Tamar Golan"],
    ["j-salary-2", "2026-05-11", "decision", "Raised the job-search floor to at least 55k ILS/month gross plus equity.", "55k ILS", "j-start"],
    ["j-monday", "2026-06-18", "fact", "monday.com: first call with hiring manager Erez Shani on 2026-06-18.", "Erez Shani"],
    ["j-wix-offer", "2026-08-20", "decision", "Wix offered 52k ILS/month plus RSUs; Dana declined it to stay for the Split launch.", "52k ILS/month"],
    ["j-lemonade", "2026-08-25", "fact", "ראיון בחברת Lemonade עם רוני אשכנזי לתפקיד Group PM נקבע ל-3 בספטמבר.", "רוני אשכנזי"],
    ["j-pause", "2026-09-12", "decision", "Job search on hold until after the Split launch in October 2026.", "on hold until after"],
  ]),
  ...rows("home-renovation", [
    ["h-scope", "2025-12-14", "fact", "Renovating the kitchen and the guest bathroom in the apartment on Ben Yehuda Street.", "Ben Yehuda"],
    ["h-budget", "2026-01-09", "decision", "Renovation budget set at 160,000 ILS.", "160,000"],
    ["h-contractor", "2026-02-11", "decision", "Hired contractor Avi Mizrahi (Mizrahi Build); his quote was 145,000 ILS.", "Avi Mizrahi"],
    ["h-dishwasher", "2026-02-27", "fact", "Dishwasher shortlist: Bosch Serie 6 vs Miele G 5000.", "Miele G 5000"],
    ["h-countertop", "2026-03-15", "decision", "משטח העבודה: קיסר אבן בגוון Frozen Terra, בהזמנה מאבן ושיש השרון.", "Frozen Terra"],
    ["h-tiles", "2026-03-30", "decision", "Bathroom tiles: 60x120 matte grey porcelain from Ceramica Negev.", "Ceramica Negev"],
    ["h-permit", "2026-04-10", "fact", "Balcony enclosure needs a municipal permit; application filed with reference number 88123.", "88123"],
    ["h-budget-2", "2026-04-20", "decision", "Renovation budget raised to 185,000 ILS after adding the balcony enclosure.", "185,000", "h-budget"],
    ["h-deposit", "2026-04-28", "result", "Paid Avi a 40% deposit (58,000 ILS) on 2026-04-28.", "58,000"],
    ["h-start", "2026-05-04", "fact", "Construction work started on 2026-05-04.", "2026-05-04"],
    ["h-finish", "2026-05-06", "fact", "Avi estimates handover on 2026-07-15.", "2026-07-15"],
    ["h-electrician", "2026-05-20", "fact", "חשמלאי: משה דהן, 054-7712345, החליף את לוח החשמל.", "משה דהן"],
    ["h-lighting", "2026-06-08", "decision", "Kitchen lighting: Flos pendants over the island, ordered from Kamchi.", "Flos"],
    ["h-delay", "2026-07-02", "fact", "Handover slipped to 2026-08-30 because the cabinet delivery is late.", "2026-08-30", "h-finish"],
    ["h-paint", "2026-07-21", "decision", "צבע לסלון: טמבור בגוון לבן שמנת (קוד 1025).", "לבן שמנת"],
  ]),
  ...rows("japan-trip", [
    ["t-dates", "2026-01-25", "decision", "Japan trip planned for 2026-10-20 to 2026-11-03.", "2026-10-20"],
    ["t-who", "2026-01-26", "fact", "Travelling: Dana, Yoav and Ari; Pita stays with Dana's parents in Ra'anana.", "Ra'anana"],
    ["t-visa", "2026-02-04", "fact", "Israelis don't need a visa for Japan for stays up to 90 days.", "up to 90 days"],
    ["t-budget", "2026-02-19", "decision", "Trip budget: 30,000 ILS total, excluding flights.", "30,000 ILS"],
    ["t-flights", "2026-03-05", "decision", "Flights: El Al LY91 direct from Tel Aviv to Tokyo Narita.", "LY91"],
    ["t-kyoto", "2026-04-14", "decision", "Booked the ryokan Yoshida-sanso in Kyoto for 3 nights.", "Yoshida-sanso"],
    ["t-jr", "2026-04-30", "fact", "לקנות JR Pass ל-7 ימים לשני מבוגרים; ארי נוסע בחינם.", "JR Pass"],
    ["t-tokyo-hotel", "2026-05-17", "decision", "Tokyo hotel: Hotel Niwa in Suidobashi, family room with a crib.", "Hotel Niwa"],
    ["t-stroller", "2026-06-03", "fact", "Bring the Joie travel stroller; small stations have stairs.", "Joie"],
    ["t-food", "2026-06-21", "fact", "בקיוטו לבדוק מסעדה צמחונית: Shigetsu במקדש Tenryu-ji.", "Shigetsu"],
    ["t-dates-2", "2026-07-30", "decision", "Japan trip moved to 2027-03-25 – 2027-04-08 (cherry blossom season) because of the Split launch.", "2027-03-25", "t-dates"],
    ["t-insurance", "2026-08-09", "decision", "Travel insurance via Harel; the policy covers Ari's allergy.", "Harel"],
    ["t-esim", "2026-09-15", "decision", "Get an Ubigi eSIM with 20GB for Japan.", "Ubigi"],
    ["t-osaka", "2026-10-11", "fact", "Osaka day plan: Kaiyukan aquarium for Ari.", "Kaiyukan"],
  ]),
  ...rows("family-health", [
    ["f-ari-born", "2025-12-02", "fact", "Ari was born on 2025-03-02 at Ichilov hospital.", "Ichilov"],
    ["f-pedi", "2025-12-09", "fact", "Ari's pediatrician is Dr. Yael Shapiro at Maccabi Ramat Aviv.", "Yael Shapiro"],
    ["f-allergy", "2025-12-30", "fact", "Ari has a cow's milk protein allergy and drinks Neocate formula.", "Neocate"],
    ["f-dentist", "2026-01-17", "fact", "Dana's dentist is Dr. Ronen Levi on Dizengoff 99.", "Ronen Levi"],
    ["f-yoav-back", "2026-02-22", "fact", "יואב סובל מכאבי גב; פיזיותרפיה אצל ענבל כהן פעמיים בשבוע.", "ענבל כהן"],
    ["f-pita-vet", "2026-03-12", "fact", "Pita's vet is Dr. Gadi at VetCare Florentin; rabies shot due every March.", "VetCare"],
    ["f-thyroid", "2026-04-02", "fact", "Dana takes Euthyrox 50mcg daily for hypothyroidism.", "Euthyrox"],
    ["f-daycare", "2026-04-19", "fact", "ארי במעון גן השקמה ברחוב ארלוזורוב, 7:45-16:00.", "גן השקמה"],
    ["f-pedi-2", "2026-05-25", "decision", "Switched Ari to a new pediatrician, Dr. Daniel Oren at Maccabi Dizengoff, closer to home.", "Daniel Oren", "f-pedi"],
    ["f-dentist-2", "2026-06-30", "decision", "Dana moved to Dr. Maya Klein (Smile Clinic, Ibn Gabirol) since Dr. Levi retired.", "Maya Klein", "f-dentist"],
    ["f-vaccine", "2026-09-08", "result", "Ari got his 18-month MMRV vaccine on 2026-09-08 at Tipat Halav Arlozorov.", "MMRV"],
    ["f-growth", "2026-09-09", "result", "Ari at 18 months: 82 cm and 11.2 kg.", "82 cm"],
    ["f-allergy-2", "2026-10-05", "result", "עדכון: ארי עבר מבחן תגר לחלב והוא כבר יכול לאכול מוצרי חלב אפויים.", "מוצרי חלב אפויים", "f-allergy"],
    ["f-insurance", "2026-10-20", "fact", "The whole family has Maccabi Sheli supplementary insurance.", "Maccabi Sheli"],
  ]),
  ...rows("finances-taxes", [
    ["m-bank", "2025-12-12", "fact", "Main bank: Bank Leumi, joint account with Yoav.", "Leumi"],
    ["m-accountant", "2026-01-07", "fact", "Accountant is Orly Ben-Ami (CPA); she files the annual tax report.", "Orly Ben-Ami"],
    ["m-mortgage", "2026-01-30", "fact", "Mortgage of 1.2M ILS on a prime-based track at prime minus 0.5%, with Mizrahi Tefahot.", "Mizrahi Tefahot"],
    ["m-esop", "2026-02-01", "fact", "Kesef equity: 12,000 options on a 4-year vest; the cliff passed on 2026-02-01.", "12,000 options"],
    ["m-pension", "2026-02-14", "fact", "קרן הפנסיה של דנה במור, דמי ניהול 0.15% מצבירה.", "0.15%"],
    ["m-tax-deadline", "2026-03-05", "fact", "The 2025 tax report documents are due to Orly by 2026-04-30.", "2026-04-30"],
    ["m-savings", "2026-04-15", "decision", "Emergency fund target is 6 months of expenses (about 90,000 ILS) in a money-market fund at IBI.", "IBI"],
    ["m-budget", "2026-05-01", "decision", "תקציב משפחתי חודשי: 24,000 ש\"ח, כולל 5,200 ש\"ח למעון.", "24,000"],
    ["m-refund", "2026-07-14", "result", "Got a 2025 tax refund of 6,840 ILS thanks to child credit points for Ari.", "6,840"],
    ["m-keren", "2026-08-03", "fact", "Keren hishtalmut is at Altshuler Shaham and becomes withdrawable in 2027-06.", "Altshuler"],
    ["m-donation", "2026-09-28", "decision", "Yearly donation of 1,800 ILS to Latet (section 46 tax credit).", "Latet"],
  ]),
  ...rows("side-project-app", [
    ["s-idea", "2025-12-22", "fact", "Side project: Tikkun, a Hebrew-first habit tracker built with React Native and Supabase.", "Supabase"],
    ["s-cofounder", "2026-01-11", "fact", "Building it in the evenings with friend Lior Avraham, an iOS developer.", "Lior Avraham"],
    ["s-mvp", "2026-02-08", "decision", "MVP scope: streaks, reminders and Shabbat mode (no notifications from Friday sunset to Saturday night).", "Shabbat mode"],
    ["s-pricing", "2026-03-19", "decision", "Pricing: freemium with premium at 14.90 ILS per month.", "14.90"],
    ["s-name", "2026-04-26", "decision", "Renamed the habit app from Tikkun to Ritma and bought the ritma.app domain.", "ritma.app", "s-idea"],
    ["s-design", "2026-05-30", "fact", "Noa Friedman is doing the Figma design system as a favor.", "Figma"],
    ["s-testflight", "2026-07-12", "result", "TestFlight beta started on 2026-07-12 with 37 testers.", "37 testers"],
    ["s-widget", "2026-08-06", "result", "פידבק מהבטא: המשתמשים מבקשים ווידג'ט למסך הבית.", "ווידג'ט"],
    ["s-grant", "2026-08-27", "fact", "הגשנו בקשה למענק תנופה של רשות החדשנות.", "תנופה"],
    ["s-analytics", "2026-09-20", "result", "Analytics on self-hosted PostHog; D7 retention in the beta is 31%.", "D7 retention"],
    ["s-pricing-2", "2026-10-15", "decision", "New Ritma pricing: a single 99 ILS/year plan, the monthly plan is dropped.", "99 ILS/year", "s-pricing"],
    ["s-launch", "2026-11-02", "decision", "App Store launch target for Ritma: 2027-01-15.", "2027-01-15"],
  ]),
  ...rows("running-training", [
    ["r-goal", "2025-12-08", "decision", "Goal: the Tel Aviv half marathon (21.1 km) on 2026-02-27, target sub-2:00.", "sub-2:00"],
    ["r-coach", "2025-12-28", "fact", "Coach is Itai from the Run TLV club; group runs Tue/Thu 06:00 in Yarkon Park.", "Yarkon Park"],
    ["r-shoes", "2026-01-16", "fact", "Running shoes: ASICS Novablast 4, replaced every ~600 km.", "Novablast 4"],
    ["r-watch", "2026-02-06", "fact", "Uses a Garmin Forerunner 265 synced to Strava.", "Forerunner 265"],
    ["r-result", "2026-02-28", "result", "Finished the Tel Aviv half marathon in 1:57:42.", "1:57:42"],
    ["r-hr", "2026-04-04", "fact", "דופק מנוחה 52, דופק מקסימלי 188.", "דופק מנוחה 52"],
    ["r-injury", "2026-08-11", "fact", "שין ספלינטס ברגל שמאל באוגוסט 2026; שבועיים מנוחה מריצה.", "שין ספלינטס"],
    ["r-shoes-2", "2026-08-26", "decision", "Switched running shoes to Hoka Mach 6 after the Novablast caused shin pain.", "Hoka Mach 6", "r-shoes"],
    ["r-next", "2026-10-01", "decision", "Next race: Jerusalem half marathon on 2027-03-19.", "2027-03-19"],
    ["r-volume", "2026-11-05", "fact", "Current weekly volume: 35 km over 4 runs.", "35 km"],
  ]),
  ...rows("car", [
    ["c-car", "2025-12-16", "fact", "Car: a white 2021 Kia Niro EV.", "2021 Kia Niro"],
    ["c-insurance", "2026-02-01", "fact", "Car insurance with Ayalon renews every February 1; the 2026 premium was 4,950 ILS.", "Ayalon"],
    ["c-service", "2026-03-14", "result", "Last service at Kia Talpiot on 2026-03-14 at 45,000 km.", "45,000 km"],
    ["c-charger", "2026-04-22", "fact", "Home charger: Wallbox Pulsar at the building's parking spot 17.", "Wallbox"],
    ["c-replace", "2026-05-09", "decision", "Plan: sell the car in 2027 and get a BYD Atto 3 or a Tesla Model Y.", "BYD Atto 3"],
    ["c-test", "2026-05-27", "fact", "טסט שנתי לרכב צריך לעשות עד 2026-06-30.", "טסט שנתי"],
    ["c-ticket", "2026-07-02", "fact", "Got a 250 ILS parking ticket from the municipality and appealed it on 2026-07-02.", "appealed"],
    ["c-garage", "2026-08-18", "fact", "מוסך מועדף: מוסך אלון ביפו, טלפון 03-6812233.", "מוסך אלון"],
    ["c-keep", "2026-10-09", "decision", "Decided to keep the Kia Niro until 2028; no new car for now.", "until 2028", "c-replace"],
  ]),
  ...rows("friends-and-people", [
    ["x-yoav", "2025-12-03", "fact", "Yoav (Dana's partner) teaches high-school physics at Ironi Alef.", "Ironi Alef"],
    ["x-parents", "2025-12-26", "fact", "ההורים של דנה, רינה ושמואל לוי, גרים ברעננה.", "רינה ושמואל"],
    ["x-yoav-diet", "2026-01-14", "fact", "Yoav has celiac disease, so restaurants must have gluten-free options.", "celiac"],
    ["x-babysitter", "2026-02-09", "fact", "Babysitter: Lihi, 60 ILS/hour, available Tuesday and Thursday evenings.", "60 ILS/hour"],
    ["x-maya", "2026-03-18", "fact", "Best friend Maya Rosen moved to Berlin in March 2026 and works at N26.", "N26"],
    ["x-sister", "2026-04-08", "fact", "Dana's sister Noga Levi is a nurse at Sheba; her kids are Itamar (6) and Shira (3).", "Sheba"],
    ["x-neighbors", "2026-05-15", "fact", "The upstairs neighbors, the Cohens, have a spare key to the apartment.", "the Cohens"],
    ["x-mentor", "2026-06-06", "fact", "מנטורית: אורנה ברק, פגישה פעם בחודש בבית קפה אלבי.", "אורנה ברק"],
    ["x-yoav-bday", "2026-06-20", "fact", "Yoav's birthday is July 14 (born 1990).", "July 14"],
    ["x-gift", "2026-06-28", "fact", "רעיון מתנה ליואב: שעון Garmin Instinct.", "Garmin Instinct"],
    ["x-babysitter-2", "2026-09-17", "fact", "New babysitter Adi replaces Lihi (who started army service); 65 ILS/hour.", "65 ILS/hour", "x-babysitter"],
    ["x-maya-bday", "2026-11-10", "fact", "Maya's birthday is December 3; Dana wants to send her a Sally Rooney novel.", "Sally Rooney"],
  ]),
];

/** Long-form docs saved with `write` (artifacts), as an agent would save a deliverable. */
export const ARTIFACTS: (FixtureNote & { body: string })[] = [
  { key: "a-itinerary", topic: "japan-trip", kind: "artifact", at: "2026-08-02", via: "artifact", title: "Japan itinerary draft", evidence: "Arashiyama bamboo grove",
    text: "", body: "# Japan itinerary draft\n\n- Days 1-4: Tokyo (Ueno zoo, teamLab Planets, Asakusa)\n- Days 5-7: Kyoto (Arashiyama bamboo grove early morning, Fushimi Inari lower gates)\n- Day 8: Osaka\n- Days 9-14: flexible, maybe Hakone\n" },
  { key: "a-reno-budget", topic: "home-renovation", kind: "artifact", at: "2026-04-21", via: "artifact", title: "Renovation cost breakdown", evidence: "Cabinets: 42,000",
    text: "", body: "# Renovation cost breakdown\n\n| Item | ILS |\n|---|---|\n| Cabinets: 42,000 | carpentry by Nagariyat Ha'Ir |\n| Countertop | 18,500 |\n| Bathroom | 31,000 |\n| Balcony enclosure | 26,000 |\n| Electrical | 9,800 |\n" },
  { key: "a-prd", topic: "kesef-work", kind: "artifact", at: "2026-02-20", via: "artifact", title: "Kesef Split PRD summary", evidence: "split by item",
    text: "", body: "# Kesef Split PRD summary\n\nProblem: friends settle shared bills in cash or chats. Solution: split by item or evenly from a card transaction, request money via contacts, auto-remind after 48h. Non-goals: group wallets. Success metric: 25% of active users split once in 90 days.\n" },
  { key: "a-training", topic: "running-training", kind: "artifact", at: "2026-11-06", via: "artifact", title: "Training plan Jerusalem half", evidence: "hill repeats on Sataf",
    text: "", body: "# Training plan for the Jerusalem half\n\n- Tue: intervals with Run TLV\n- Thu: tempo 8 km\n- Fri: long run 14-18 km including hill repeats on Sataf trails every other week\n- Strength: 2x/week\n" },
  { key: "a-case-study", topic: "job-search", kind: "artifact", at: "2026-03-08", via: "artifact", title: "Portfolio case study activation", evidence: "activation case study",
    text: "", body: "# Portfolio: activation case study\n\nHow Dana's squad moved card activation with a redesigned onboarding: pre-filled KYC, instant virtual card, first-purchase cashback. Includes before/after funnels.\n" },
];

export const ALL: FixtureNote[] = [...NOTES, ...ARTIFACTS];
export const byKey = new Map(ALL.map((n) => [n.key, n]));
/** key of the newer note that supersedes the given key. */
export const supersededBy = new Map(ALL.filter((n) => n.supersedes).map((n) => [n.supersedes!, n.key]));

/** Seed the persona: topics (overview + summary via write), then notes/artifacts in chronological order. */
export async function seedSpace(db: Db, p: Principal): Promise<{ warnings: string[] }> {
  const warnings: string[] = [];
  const topicIds: Record<string, string> = {};
  for (const [slug, t] of Object.entries(TOPICS)) {
    const r: any = await db.transaction((tx) => write(tx, p, { stance: "confirmed", shape: "overview", confirm_create: true,
      create_topic: { title: t.title, slug, summary: t.summary, confirm: true },
      fields: { title: t.title, summary: t.summary, body: `# ${t.title}\n\n${t.summary}.\n\n## Current state\n\n## Open questions\n` } }));
    if (r.error) throw new Error(`seed topic ${slug}: ${r.error} ${r.message ?? ""}`);
    topicIds[slug] = r.topic_id;
  }
  for (const n of [...ALL].sort((a, b) => a.at.localeCompare(b.at))) {
    const r: any = n.via === "artifact"
      ? await db.transaction((tx) => write(tx, p, { stance: "confirmed", shape: "artifact", slug: n.key.replace(/^a-/, ""), topic_id: topicIds[n.topic!], confirm_create: true,
          fields: { title: n.title, body: (n as any).body } }))
      : await db.transaction((tx) => remember(tx, p, { note: n.text, topic: n.topic ?? undefined, kind: n.kind, stance: "confirmed", at: n.at }));
    if (r.error || (r.status && r.status !== "saved")) warnings.push(`${n.key}: ${r.error ?? r.status} ${r.existing ?? r.message ?? ""}`);
  }
  return { warnings };
}
