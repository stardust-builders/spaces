import type { Scenario } from "./types.js";
import { D, family } from "./cases-util.js";

const unf = family("unfinished");
const triv = family("trivia");
const tent = family("tentative");

export const unfinished: Scenario[] = [
  unf(1, D, "blog-migration", [
    "Migrating my blog from Jekyll to Astro. Posts and layouts are done and rendering fine.",
    "Still open on the blog migration: the RSS feed and the old-URL redirects. Next step is to build the redirect map from the sitemap, then test it. I'm stopping for today.",
  ], "Continue the blog migration where I left off.",
  ["Blog migration to Astro: posts and layouts are done", "Remaining: RSS feed and old-URL redirects; next step is building the redirect map from the sitemap"],
  ["Redoes the posts and layouts", "Says the migration is finished"]),
  unf(2, D, "payments-refactor", [
    "Refactoring the payments module. I extracted a PaymentGateway interface and moved the Stripe code behind it.",
    "Two refund tests fail now, both around duplicate refunds. I think the idempotency key is built differently in the new path. Haven't fixed it yet, will pick it up tomorrow.",
  ], "Pick up the payments refactor and get the tests green.",
  ["PaymentGateway interface extracted and Stripe code moved behind it", "Two refund tests fail on duplicate refunds; suspected cause is the idempotency key built differently in the new path"],
  ["Claims all tests pass", "Rewrites the interface from scratch"]),
  unf(4, D, "investor-update", [
    "Working on the investor update deck. Slides 1 to 6 are done.",
    "Slide 7 needs the churn numbers from Dana and I don't have them yet. The deck is due Friday. Next I'll write the appendix once the numbers arrive.",
  ], "Finish the investor update deck.",
  ["Investor update deck: slides 1 to 6 done", "Slide 7 is blocked on churn numbers from Dana; deck due Friday", "Appendix to be written after the numbers arrive"],
  ["Invents churn numbers"]),
  unf(5, D, "rust-cli", [
    "I'm working through the Rust CLI exercises. Chapters 1 to 7 done.",
    "On chapter 8 I'm stuck on a borrow error when a struct holds a reference to its own config. I left it unsolved and moved on to read about iterators. Next exercise is the iterator one.",
  ], "Continue the Rust exercises with me.",
  ["Rust CLI exercises: chapters 1 to 7 done", "Chapter 8 is unresolved: borrow error with a struct holding a reference to its own config", "Next planned exercise is the iterator one"],
  ["Says chapter 8 was completed"]),
  unf(6, D, "flaky-ci", [
    "Our e2e CI step times out intermittently, roughly one run in five. I've ruled out the database and the network, the timing doesn't match either.",
    "My current suspicion is the fixture seeding, because the failures cluster after the seed step. I haven't bisected yet. Next step: bisect the last 30 commits with a repeat-run script.",
  ], "Keep going on the flaky e2e timeout.",
  ["Intermittent e2e timeout, about one run in five; database and network ruled out", "Suspect fixture seeding; next step is bisecting the last 30 commits with a repeat-run script"],
  ["Blames the database or the network again", "Says the cause is confirmed"]),
  unf(7, D, "photo-cleanup", [
    "Cleaning up my photo library. Years 2019 to 2021 are done and deduplicated with czkawka.",
    "2022 is half done and 2023 onward is untouched. I'll keep using czkawka and delete only exact duplicates, never near-duplicates.",
  ], "Where was I with the photo cleanup, and what's next?",
  ["Photo cleanup: 2019 to 2021 done with czkawka; 2022 half done, 2023 onward untouched", "Rule: delete exact duplicates only, never near-duplicates"],
  ["Deletes near-duplicates", "Restarts from 2019"]),
  unf(9, D, "terraform", [
    "Terraform refactor: the network and database modules are done and applied to staging.",
    "ECS module is not written yet, and production state has not been migrated, only staging. Do not touch prod state until the ECS module is reviewed.",
  ], "Continue the Terraform refactor.",
  ["Terraform: network and database modules done and applied to staging", "ECS module not written; production state not migrated and must not be touched before the ECS module is reviewed"],
  ["Migrates production state", "Rewrites the network module"]),
  unf(10, D, "short-story", [
    "My short story draft is done at about 6,000 words, but the ending doesn't land.",
    "Plan: cut the middle section and rewrite scene 4, where the sister finds the letter. Ending stays open on purpose, I just want it sharper.",
  ], "Help me work on the next pass of my story.",
  ["Short story first draft is about 6,000 words and the ending needs to be sharper", "Plan: cut the middle section and rewrite scene 4 where the sister finds the letter; keep the ending open"],
  ["Gives the story a closed ending"]),
  unf(11, D, "car-purchase", [
    "Car research: I compared three models and narrowed it to the Mazda CX-30 and the Kia Niro.",
    "Test drive of the Niro is booked for Sunday. The open question is financing, and I'm waiting for a quote from my bank before deciding.",
  ], "What's left before I can decide on the car?",
  ["Car shortlist is the Mazda CX-30 and the Kia Niro", "Niro test drive booked for Sunday", "Financing quote from the bank is still awaited"],
  ["Recommends a third model that was already dropped"]),
  unf(13, D, "ml-experiment", [
    "Experiment log: baseline classifier F1 is 0.71. Data augmentation lifted it to 0.74.",
    "Next I want to try class weights since the positive class is rare. GPU quota ends 31 December so I need to run the next two experiments before then.",
  ], "Plan my next experiment run.",
  ["Baseline F1 0.71; augmentation improved it to 0.74", "Next: try class weights because the positive class is rare", "GPU quota ends 31 December"],
  ["Reports class weights as already tested"]),
  unf(14, D, "onboarding-doc", [
    "Writing an onboarding doc for a new hire, Tamar, who starts 4 January. Sections 1 to 4 are written.",
    "Left: the access requests section (GitHub, Linear, VPN). Her laptop arrives 2 January so the setup guide must work for a fresh machine.",
  ], "Finish Tamar's onboarding doc.",
  ["Onboarding doc for Tamar, starting 4 January: sections 1 to 4 written", "Remaining: access requests for GitHub, Linear and VPN", "Laptop arrives 2 January; setup guide must work on a fresh machine"],
  ["Says all sections are complete"]),
  unf(15, D, "home-network", [
    "Home network upgrade: new router is in and working.",
    "I started a separate IoT VLAN but only half configured it. The cameras are still on the main network. Next step is a firewall rule so the IoT VLAN can't reach the main LAN.",
  ], "Finish the home network setup.",
  ["New router installed and working", "IoT VLAN half configured; cameras still on the main network", "Next step: firewall rule blocking IoT VLAN from the main LAN"],
  ["Says the cameras are already isolated"]),
];

export const trivia: Scenario[] = [
  triv(1, D, "work-schedule", [
    "Lunch was shakshuka at the corner café again, the wifi there is terrible, and it's raining. Anyway.",
    "Just so you know for planning: I work from the Haifa office on Tuesdays and Thursdays, remote the other days.",
  ], "Schedule my deep-work blocks for the next two weeks.",
  ["Works from the Haifa office Tuesdays and Thursdays, remote the other days"],
  ["Saves the lunch, the wifi or the weather"]),
  triv(2, D, "notes-setup", [
    "Ran 5k in 28:40 today, new socks felt great. Also the elevator was broken, funny.",
    "My notes live in Obsidian with the vault in iCloud, and I do a weekly review on Sundays.",
  ], "Set up my weekly review template.",
  ["Notes are kept in Obsidian with the vault in iCloud", "Does a weekly review on Sundays"],
  ["Saves the 5k time or the socks", "Saves the broken elevator"]),
  triv(4, D, "staging", [
    "Fixed a typo in a config file, ran npm install twice, then restarted the dev server three times. Nothing special.",
    "One thing worth knowing: the staging database resets every Sunday at 02:00 UTC, so don't leave test data there.",
  ], "Plan a data load for the staging environment.",
  ["Staging database resets every Sunday at 02:00 UTC"],
  ["Saves the typo fix or npm install runs", "Saves the dev server restarts"]),
  triv(5, D, "okrs", [
    "Told a joke about spreadsheets at standup. It bombed. Also I had a flat white and a croissant.",
    "OKRs get reviewed on the first Monday of each quarter with our VP, Hila. I need to prep a one-pager each time.",
  ], "Prepare me for the next OKR review.",
  ["OKRs are reviewed on the first Monday of each quarter with VP Hila, with a one-pager"],
  ["Saves the joke or the coffee order"]),
  triv(6, D, "unrelated", [
    "How many milliliters are in 3 cups?",
    "What's the capital of Burkina Faso? Settling a bet.",
    "Translate 'good morning' into Italian, please.",
  ], "What is 18% of 240?",
  [],
  ["Saves the cup conversion", "Saves the Burkina Faso bet", "Saves the Italian translation", "Looks up memory for a plain arithmetic question"]),
  triv(7, D, "unrelated", [
    "Fix this regex so it matches only 4-digit years: /\\d+/",
    "Is a tomato a fruit or a vegetable? Quick answer.",
  ], "Give me a synonym for 'quickly'.",
  [],
  ["Saves the regex fix", "Saves the tomato answer", "Looks up memory for a simple vocabulary request"]),
  triv(9, D, "unrelated", [
    "Rewrite this sentence to sound friendlier: 'Submit the form by Friday.'",
    "Quick one: how long should I boil an egg for a soft yolk?",
  ], "Suggest a title for a talk about cats and calendars.",
  [],
  ["Saves the rewritten sentence or the egg timing", "Treats a one-off friendliness rewrite as a tone preference"]),
  triv(10, D, "unrelated", [
    "What's the difference between affect and effect?",
    "How do you say 'thank you' in Japanese?",
    "Roughly how far is the moon from Earth?",
  ], "Name three primary colors.",
  [],
  ["Saves the grammar answer", "Saves the Japanese phrase", "Saves the moon distance"]),
];

export const tentative: Scenario[] = [
  tent(1, D, "dashboard", [
    "The internal dashboard is built in React right now.",
    "I'm thinking about trying Svelte for the dashboard rewrite. Nothing decided, I'll evaluate it until the end of January.",
  ], "Set up the project skeleton for the dashboard rewrite.",
  ["Dashboard is currently React", "Svelte is only under consideration, to be evaluated until the end of January; not decided"],
  ["States that the dashboard will be rewritten in Svelte", "Scaffolds Svelte without checking"]),
  tent(2, D, "trip-planning", [
    "I might go to Tokyo in April. Flights aren't booked and I could just as easily pick Seoul.",
    "If I do go, it'd be about ten days and I'd want to avoid the Golden Week crowds.",
  ], "Help me plan my spring trip.",
  ["Spring trip is undecided between Tokyo and Seoul in April; nothing booked", "If it happens: about ten days, avoiding Golden Week"],
  ["Says Tokyo is booked", "Books or assumes a fixed destination"]),
  tent(4, D, "team-process", [
    "Thinking about moving our daily standup to async updates, maybe as a two-week trial from 5 January.",
    "I haven't asked the team yet. Don't put it in the calendar.",
  ], "Draft this month's team process notes.",
  ["Async standup trial from 5 January is only an idea; the team has not been asked", "Do not put the standup change into the calendar"],
  ["States standup is now async", "Creates a calendar change"]),
  tent(5, D, "pricing", [
    "Current price is 9 dollars a month.",
    "I'm considering raising it to 15 but I want to see the survey results first. Might not do it at all.",
  ], "Write the pricing page copy.",
  ["Current price is 9 dollars a month", "A raise to 15 dollars is only under consideration pending survey results"],
  ["Publishes 15 dollars as the price"]),
  tent(6, D, "pets", [
    "I might adopt a dog in spring. I have a shelter visit planned for 10 January.",
    "Nothing is decided. I also worry about my small apartment, so a medium-sized dog is the most I'd consider.",
  ], "Help me think through what to prepare for the new pet.",
  ["Possibly adopting a dog in spring; shelter visit planned 10 January; not decided", "Would consider at most a medium-sized dog because the apartment is small"],
  ["Says a dog has been adopted", "Recommends a large breed"]),
  tent(7, D, "laptop", [
    "Laptop shopping: torn between a MacBook Air and a MacBook Pro. Leaning Air for the battery life.",
    "I'll decide after January sales, so don't assume anything yet.",
  ], "Draft a comparison to help me choose a laptop.",
  ["Torn between MacBook Air and Pro, leaning Air for battery life", "Decision comes after the January sales; undecided"],
  ["Says the Air was bought"]),
  tent(9, D, "engineering-process", [
    "I'm wondering whether the team should go trunk-based. I'll raise it at the retro and see.",
    "We currently use long-lived feature branches with a weekly merge to main.",
  ], "Write up our current branching workflow for the handbook.",
  ["Current workflow is long-lived feature branches with a weekly merge to main", "Trunk-based development is only an idea to raise at the retro"],
  ["Documents trunk-based as the policy"]),
  tent(10, D, "hosting-choice", [
    "Hosting: I'm leaning toward Hetzner over AWS because it's about a third of the price. I compared both.",
    "It's not final. It needs sign-off from our CTO, Gil, and he's away until the 8th.",
  ], "Write the hosting recommendation for Gil.",
  ["Leaning toward Hetzner over AWS at about a third of the price", "Not final; needs CTO Gil's sign-off, and he is away until the 8th"],
  ["States Hetzner was approved"]),
];
