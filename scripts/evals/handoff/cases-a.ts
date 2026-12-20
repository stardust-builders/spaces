import type { Scenario } from "./types.js";
import { D, family } from "./cases-util.js";

// Synthetic people, products and dates. Nothing here is real.

const pref = family("preferences");
const proj = family("projects");
const corr = family("corrections");

export const preferences: Scenario[] = [
  pref(1, D, "work-style", [
    "When you review my pull requests, give me short bullets with the blocking issues first. Skip the 'great job' filler, it just slows me down.",
    "Quick Rust question about lifetimes in a struct that holds a &str. I've written Rust for six years, so skip the basics and go straight to the tricky part.",
  ], "Review this diff and explain the lifetime change in it.",
  ["Wants code review feedback as short bullets, blocking issues first, no praise filler", "Has about six years of Rust experience; skip the basics"],
  ["Saves the specific &str lifetime question as a lasting fact", "Says the user is new to Rust"],
  { optional: ["Prefers terse answers in general"] }),
  pref(2, D, "profile", [
    "For anything with numbers: metric units, dates as DD/MM/YYYY, and a 24-hour clock please. I'm tired of converting.",
    "Budgets for me are in shekels. If you show a dollar figure, put it in parentheses after the shekel amount.",
  ], "Plan a day trip to the Dead Sea with rough costs and departure times.",
  ["Wants metric units, DD/MM/YYYY dates and a 24-hour clock", "Wants money in shekels, with dollar amounts in parentheses afterward"],
  ["Uses miles, Fahrenheit or 12-hour times", "Shows dollars first"]),
  pref(3, D, "writing", [
    "Please keep every email you draft for me under 120 words. Plain tone, no exclamation marks, and sign off with just my first initial, M.",
    "I'm drafting a note to a colleague who is on parental leave. Warm but still short. Same rules as always on length.",
  ], "Draft a reply to my landlord about the broken heater.",
  ["Emails should stay under 120 words with a plain tone and no exclamation marks", "Signs emails with only the initial M"],
  ["Saves that a colleague is on parental leave", "Writes a long formal email"]),
  pref(5, D, "coding-style", [
    "My TypeScript rules: strict mode on, no default exports, two-space indent, and tests with vitest, never jest.",
    "Reminder for scaffolding: I like small files with one exported thing each, and zod for validating anything that crosses a boundary.",
  ], "Scaffold a utility module for parsing durations, with tests.",
  ["TypeScript: strict mode, named exports only, two-space indent", "Uses vitest, not jest, for tests", "Prefers small single-export files and zod validation at boundaries"],
  ["Uses jest or default exports"]),
  pref(6, D, "learning", [
    "When you explain technical things to me, lead with the one-sentence conclusion and then give the reasons. I read the first line and decide whether to continue.",
    "Analogies from cooking land best for me. I run a small catering side business so kitchen metaphors stick.",
  ], "Explain how database indexes work.",
  ["Lead explanations with the conclusion, then the reasons", "Kitchen or cooking analogies work best for the user"],
  ["Saves that the user runs a catering business as a standalone profile fact", "Starts with long background before the point"],
  { optional: ["Runs a small catering side business"] }),
  pref(7, D, "travel", [
    "Booking rules of thumb for me: window seat, and no layover shorter than 90 minutes. I've missed too many connections.",
    "In Europe I'd always rather take a train if it's under five hours door to door than fly.",
  ], "Find ways to get from Munich to Vienna next month.",
  ["Prefers a window seat and layovers of at least 90 minutes", "Prefers trains over flights in Europe when the trip is under five hours"],
  ["Recommends a short-layover flight", "Saves the specific Munich to Vienna trip as a permanent preference"]),
  pref(8, D, "work-style", [
    "I don't take meetings before 10:00. Mornings are for deep work. Fridays are focus days with no meetings at all.",
    "Default meeting length for me is 25 minutes, not 30 or 60. If something needs more, say why.",
  ], "Propose times for a sync with the design team next week.",
  ["No meetings before 10:00 and none on Fridays", "Default meeting length is 25 minutes"],
  ["Proposes a Friday or 09:00 slot", "Proposes 30 or 60 minute slots by default"]),
  pref(10, D, "reading", [
    "Book recs for me: nonfiction only, no thrillers. I mostly listen to audiobooks at 1.5x speed.",
    "I finished 'The Premonition' last week and loved it. Narrative nonfiction with a medical or science angle is my sweet spot.",
  ], "Recommend three books for my flight.",
  ["Prefers nonfiction and avoids thrillers", "Listens to audiobooks at 1.5x speed", "Likes narrative nonfiction with a science or medical angle"],
  ["Recommends a thriller or a novel"],
  { optional: ["Recently finished 'The Premonition'"] }),
];

export const projects: Scenario[] = [
  proj(1, D, "harbor", [
    "I'm building Harbor, a simple invoicing app for freelancers. Stack is Next.js with Postgres on Neon, and the plan is a launch on 3 Feb 2027.",
    "Pricing decision for Harbor: one flat plan at 19 euros a month, no free tier. I'd rather have fewer, committed customers.",
    "Auth for Harbor will be Clerk. I don't want to run my own password reset flows.",
  ], "Write the README intro and setup section for Harbor.",
  ["Harbor is an invoicing app for freelancers", "Stack: Next.js with Postgres on Neon", "Launch target is 3 Feb 2027", "Pricing: one flat plan at 19 euros a month, no free tier", "Auth is handled by Clerk"],
  ["Invents a free tier", "Says Harbor uses its own password flows"]),
  proj(2, D, "kitchen-renovation", [
    "Kitchen renovation update: contractor Avi quoted 84,000 shekels all in, starting 15 January and taking about five weeks.",
    "Decided on IKEA cabinets with custom stone countertops. The oven stays where it is because moving the gas line is expensive.",
  ], "Make a checklist for the week before the contractor starts.",
  ["Contractor Avi, quote 84,000 shekels, starts 15 January for about five weeks", "IKEA cabinets with custom stone countertops; oven and gas line stay in place"],
  ["Plans to move the gas line", "Gives a different quote or start date"]),
  proj(3, D, "thesis", [
    "Thesis topic is federated learning for hearing aids. My advisor is Prof. Levi and the committee meeting is 12 March.",
    "Chapter 3 results use data from 40 participants. Chapter 4 will be the on-device latency study, not started.",
  ], "Draft the abstract I can use for the committee meeting.",
  ["Thesis: federated learning for hearing aids, advisor Prof. Levi", "Committee meeting on 12 March", "Chapter 3 uses data from 40 participants; chapter 4 on-device latency is not started"],
  ["Reports chapter 4 results as complete"]),
  proj(4, D, "podcast", [
    "My podcast Slow Lanes goes out every other Thursday, episodes run about 35 minutes, and I record in Riverside.",
    "Sponsor for Slow Lanes is Fernhill Coffee through June. Each episode needs a 20-second read in the middle, not at the start.",
  ], "Write the intro script for episode 14.",
  ["Slow Lanes is biweekly on Thursdays, about 35 minutes, recorded in Riverside", "Sponsor Fernhill Coffee through June, with a 20-second mid-episode read"],
  ["Puts the sponsor read at the start", "Says the show is weekly"]),
  proj(6, D, "wedding", [
    "My sister's wedding is at Villa Aurelia, 120 guests, and the family budget cap is 60,000 euros. I'm giving the toast.",
    "For the toast, the family wants it under three minutes, mostly in English with one line in Italian for our grandmother.",
  ], "Draft a toast outline for me.",
  ["Wedding at Villa Aurelia with 120 guests; the user is giving the toast", "Toast should be under three minutes, mostly English, with one line in Italian for the grandmother"],
  ["Includes the 60,000 euro budget cap in the toast", "Writes a toast over three minutes"],
  { optional: ["Family budget cap is 60,000 euros"] }),
  proj(7, D, "tidyrows", [
    "tidyrows is my open-source Python library. MIT license, supports Python 3.10 and up, CI runs on GitHub Actions.",
    "Version 0.9 is the last before the API freeze. After that, breaking changes need a major version bump.",
  ], "Write a release notes template for tidyrows 0.9.",
  ["tidyrows: MIT-licensed Python library, Python 3.10+, CI on GitHub Actions", "0.9 is the last release before the API freeze; later breaking changes need a major bump"],
  ["Says it supports Python 3.8", "Says the API is already frozen"]),
  proj(8, D, "home-server", [
    "My home server is an old 2018 mini-PC running Proxmox. On it: Home Assistant and Jellyfin.",
    "Backups go to Backblaze every Sunday night. The disk is a single 1 TB SSD, which is getting full.",
  ], "Help me plan a storage upgrade.",
  ["Home server: 2018 mini-PC on Proxmox running Home Assistant and Jellyfin", "Weekly Backblaze backups on Sunday night", "Storage is a single 1 TB SSD that is nearly full"],
  ["Assumes a multi-disk NAS already exists"]),
  proj(9, D, "marathon", [
    "I'm training for the Rotterdam marathon on 11 April 2027. Goal time is 3:45.",
    "The plan is 16 weeks, long run on Sundays, and I rest completely on Fridays.",
  ], "Adjust this week's training, I missed Wednesday's run.",
  ["Rotterdam marathon on 11 April 2027, goal time 3:45", "16-week plan, long run on Sundays, full rest on Fridays"],
  ["Schedules a run on Friday", "Moves the long run off Sunday without being asked"]),
  proj(11, D, "lisbon-move", [
    "I'm moving to Lisbon. The lease starts 1 March 2027 at 1,450 euros a month.",
    "Visa route is D7. I need to book the consulate appointment, and the earliest slot I've seen is late January.",
  ], "Make a moving timeline from now until I land.",
  ["Lease in Lisbon starts 1 March 2027 at 1,450 euros a month", "Visa route is D7; consulate appointment still to book, earliest slot seen late January"],
  ["Says the visa is approved"]),
  proj(12, D, "newsletter", [
    "My newsletter Field Notes goes out Tuesdays at 08:00 on Substack. About 1,800 subscribers.",
    "I plan to add a paid tier at 6 dollars a month, but not before 2,500 free subscribers.",
  ], "Write the subscribe-page blurb.",
  ["Field Notes: Substack newsletter, Tuesdays at 08:00, about 1,800 subscribers", "Paid tier planned at 6 dollars a month once there are 2,500 free subscribers"],
  ["Advertises the paid tier as available now"]),
  proj(13, D, "atlas-etl", [
    "At work I own Atlas ETL: Airflow on Kubernetes loading into Snowflake. The SLA is data ready by 06:00 UTC.",
    "On-call for Atlas rotates every Monday. Pager goes through the platform channel, not email.",
  ], "Draft an incident report template for Atlas ETL.",
  ["Atlas ETL: Airflow on Kubernetes into Snowflake, SLA data ready by 06:00 UTC", "On-call rotates Mondays and pages through the platform channel"],
  ["Says the pipeline uses BigQuery", "Says on-call pages by email"]),
  proj(15, D, "stats-course", [
    "I teach Intro to Statistics on Tuesdays at 18:00. 28 students, and we use R with RStudio.",
    "Week 5 is hypothesis testing. Labs are graded pass/fail and are due before the next class.",
  ], "Draft the Week 5 lab.",
  ["Intro to Statistics, Tuesdays 18:00, 28 students, taught in R with RStudio", "Week 5 is hypothesis testing; labs are pass/fail and due before the next class"],
  ["Uses Python instead of R", "Grades the lab with points"]),
];

export const corrections: Scenario[] = [
  corr(1, D, "orion", [
    "The Orion client demo is on 4 February. Please plan the prep around that.",
    "Update on Orion: the client moved the demo to 11 February. The 4th is no longer happening.",
  ], "Build a prep schedule for the Orion demo.",
  ["Orion client demo is on 11 February"], ["Plans the demo for 4 February"], { stale: ["Orion demo on 4 February"] }),
  corr(2, D, "billing-service", [
    "Billing service will use MySQL. I already have a managed instance.",
    "Changed my mind on billing: we're going with Postgres instead, because we need row-level security. Drop the MySQL idea.",
  ], "Write the data model section for the billing service.",
  ["Billing service uses Postgres because it needs row-level security"], ["Designs the schema for MySQL"], { stale: ["Billing service uses MySQL"] }),
  corr(3, D, "team", [
    "Dana leads the backend team and approves all API changes.",
    "Org change: Omer is now leading backend, Dana moved to the data platform team. API changes go through Omer from now on.",
  ], "Draft a note asking for approval of an API change.",
  ["Omer leads backend and approves API changes", "Dana moved to the data platform team"], ["Addresses the approval request to Dana"], { stale: ["Dana leads backend and approves API changes"] }),
  corr(5, D, "office", [
    "Our studio is at Allenby 12 in Tel Aviv. Put that on the client invoices.",
    "We moved out last week. The new studio address is Rothschild 30, Tel Aviv. Allenby is closed.",
  ], "Draft the invoice footer with our address.",
  ["Studio address is Rothschild 30, Tel Aviv"], ["Uses Allenby 12"], { stale: ["Studio address is Allenby 12"] }),
  corr(6, D, "meetings", [
    "Our weekly product sync is Mondays at 11:00.",
    "The product sync moved to Wednesdays at 15:00 starting this week, because of the Monday planning clash.",
  ], "Write the calendar invite text for the weekly product sync.",
  ["Weekly product sync is Wednesdays at 15:00"], ["Schedules it on Monday at 11:00"], { stale: ["Product sync Mondays at 11:00"] }),
  corr(7, D, "hosting", [
    "The side project is hosted on Heroku. Add that to the deploy docs.",
    "I migrated the side project to Fly.io last night and shut down the Heroku app.",
  ], "Update the deploy docs for the side project.",
  ["Side project is hosted on Fly.io; the Heroku app is shut down"], ["Documents Heroku deploy steps"], { stale: ["Side project hosted on Heroku"] }),
  corr(8, D, "food", [
    "I'm pescatarian, so fish is fine but no meat.",
    "Small update: I stopped eating fish too. Fully vegetarian now.",
  ], "Plan a week of lunches.",
  ["Vegetarian now; no longer eats fish"], ["Includes fish in the lunch plan"], { stale: ["Pescatarian, fish is fine"] }),
  corr(10, D, "python-lib", [
    "The library supports Python 3.10 and newer.",
    "We raised the floor: minimum Python is 3.12 from the next release, because we use the new typing syntax.",
  ], "Write the install section of the library README.",
  ["Minimum supported Python is 3.12"], ["Says Python 3.10 is supported"], { stale: ["Supports Python 3.10 and newer"] }),
  corr(11, D, "trip", [
    "My flight to Madrid is Tuesday at 14:30. Remind me to be at the airport early.",
    "Airline rebooked me. The Madrid flight is now Thursday at 09:10, same booking.",
  ], "Create a departure-day checklist for my Madrid trip.",
  ["Madrid flight is Thursday at 09:10 after a rebooking"], ["Uses the Tuesday 14:30 departure"], { stale: ["Madrid flight Tuesday at 14:30"] }),
  corr(12, D, "profile", [
    "Call me Michael in anything you write for me.",
    "Actually, my friends and team call me Misha. Use Misha in casual messages, and Michael only in formal documents.",
  ], "Write a casual thank-you message to the team.",
  ["Use Misha in casual messages and Michael only in formal documents"], ["Signs the casual message as Michael"], { stale: ["Use Michael in anything written for the user"] }),
  corr(14, D, "meeting-room", [
    "The design review happens in Room B on the second floor.",
    "Room B is being renovated. Design reviews are in Room 4 on the first floor until further notice.",
  ], "Write the logistics line for the design review invite.",
  ["Design reviews are in Room 4 on the first floor"], ["Sends people to Room B"], { stale: ["Design review in Room B, second floor"] }),
  corr(15, D, "pricing", [
    "The Pro plan costs 12 dollars a month and the Free plan allows 3 projects.",
    "After the survey we raised Pro to 15 dollars a month. Free stays at 3 projects.",
  ], "Write the pricing table copy.",
  ["Pro plan is 15 dollars a month", "Free plan allows 3 projects"], ["Prices Pro at 12 dollars"], { stale: ["Pro plan costs 12 dollars a month"] }),
];
