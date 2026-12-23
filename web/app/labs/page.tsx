import type { Metadata } from "next";
import Link from "next/link";
import { AnswerQuality } from "./answer-quality";
import "./labs.css";

export const metadata: Metadata = {
  title: "Spaces Labs · Cross-app memory",
  description: "A blind evaluation of what Claude Code and Codex remember when you switch apps.",
  alternates: { canonical: "https://spacesmem.com/labs" },
};

const factStages = ["Saved by the first app", "Returned by Spaces", "Used in the answer"];
// The columns align across rows. Each entry records the stage where that fact
// dropped out, or the number of stages if it made it through to the answer.
const factDropoutStages = [
  3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
  3, 3, 3, 3, 2, 2, 3, 3, 3, 2, 3, 1, 3, 1,
];

const tasks = [
  { label: "Resume work", saved: 12, found: 12, used: 12, correct: 4 },
  { label: "Similar names", saved: 4, found: 4, used: 4, correct: 4 },
  { label: "Changed date", saved: 4, found: 4, used: 2, correct: 2 },
  { label: "Hebrew → English", saved: 8, found: 6, used: 5, correct: 1 },
];

export default function LabsPage() {
  return (
    <main className="labs" id="main">
      <article>
        <header>
          <Link href="/" className="brand" aria-label="Spaces home">
            {/* The approved report uses the round Spaces mark from the product icon. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/labs/spaces-mark.png" width={26} height={26} alt="" />
            Spaces<span>Labs</span>
          </Link>
          <time dateTime="2026-12-22">22 Dec 2026</time>
        </header>
        <h1>Cross-app memory</h1>
        <div className="meta">Claude Code ↔ Codex<i aria-hidden="true" />16 runs<i aria-hidden="true" />Pilot</div>
        <p className="lead">
          Spaces delivered <b>93% of the facts</b> the next app needed. The average score rose from
          {" "}<b>3.8 to 7.4</b> out of 10.
        </p>

        <div className="figure">
          <div className="title"><span className="index" aria-hidden="true">01</span><h2>From memory to answer</h2></div>
          {factStages.map((label, stage) => (
            <div key={label}>
              <div className="row">
                {label}<b>{factDropoutStages.filter(dropout => dropout > stage).length} / {factDropoutStages.length}</b>
              </div>
              <div className="matrix" aria-hidden="true">
                {factDropoutStages.map((dropout, column) => (
                  <i key={column} className={dropout === stage ? "lost" : dropout < stage ? "absent" : undefined} />
                ))}
              </div>
            </div>
          ))}
          <p className="caption">Each column tracks one fact. Orange marks where it dropped out.</p>
        </div>

        <details>
          <summary>How retrieval works</summary>
          <div className="more">
            <p>Spaces matches the request to saved notes using keywords and meaning. It flags older versions so the next app can distinguish a correction from the original.</p>
            <p><b>One example.</b> Two clients shared the name Northwind. Dental paid a monthly retainer. Logistics paid by the hour. The second app used Dental’s correct rate in all four invoice tests.</p>
            <p>We tested these features together. The pilot doesn’t isolate how much each one helped.</p>
          </div>
        </details>

        <AnswerQuality />

        <details>
          <summary>Results by task</summary>
          <div className="more">
            <table aria-label="Pilot results by task">
              <thead><tr><th scope="col">Task</th><th scope="col">Saved</th><th scope="col">Found</th><th scope="col">Used</th><th scope="col">Correct</th></tr></thead>
              <tbody>
                {tasks.map(task => (
                  <tr key={task.label}>
                    <td>{task.label}</td><td>{task.saved}</td><td>{task.found}</td><td>{task.used}</td><td>{task.correct} / 4</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Both retrieval misses involved a writing preference given in Hebrew. In two date changes, Claude Code retrieved the correction but saved a note instead of answering.</p>
          </div>
        </details>

        <details>
          <summary>Method, overhead and data</summary>
          <div className="more">
            <p><b>Four tasks, both directions, two repeats.</b> Each run used a fresh account. We counted each required fact once per run. The 28 marks include repeated facts.</p>
            <p>For each request the same app answered without memory, with Spaces, and with the required facts in its prompt. Claude Opus graded the answers in shuffled order without the labels.</p>
            <p>Spaces scored higher than no memory in 14 runs and lower in two. Four unrelated controls scored equally and are excluded from the figures above.</p>
            <p>Across all 20 runs, Spaces added an average of 3.8 seconds and 15,651 input tokens. We used local embeddings. These results cover two coding assistants and a small set of scripted tasks.</p>
            <a href="/labs/handoff-pilot.csv" download="spaces-handoff-pilot.csv">Download per-run results (CSV) ↓</a>
          </div>
        </details>
        <footer><span>Spaces Labs</span><span>Cross-app pilot</span></footer>
      </article>
    </main>
  );
}
