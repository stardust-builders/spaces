import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export const metadata = { title: "You're invited to Spaces" };

const steps = [
  "Create your account",
  "Connect your apps",
  "Ask any of them what they know about you",
];

export default async function Join({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  if (await getSession()) redirect("/start");
  const { from } = await searchParams;
  const raw = Array.isArray(from) ? from[0] : from;
  const cleaned = (raw ?? "").replace(/[^\p{L} -]/gu, "").replace(/ +/g, " ").trim();
  const capitalized = cleaned.replace(/(^|[ -])\p{L}/gu, (letter) => letter.toUpperCase());
  const name = Array.from(capitalized).slice(0, 30).join("").trimEnd();

  return (
    <div className="onb">
      <header className="onb-nav"><Link className="logo" href="/"><i />Spaces</Link></header>
      <main id="main" className="onb-main join">
        <div className="onb-head">
          <h1>{/\p{L}/u.test(name) ? `${name} invited you to Spaces` : "You're invited to Spaces"}</h1>
          <p className="mut">One shared memory for ChatGPT, Claude, Grok and your other AI apps.</p>
        </div>
        <ol className="steps">
          {steps.map((step, i) => (
            <li key={step}><span className="step-n" aria-hidden="true">{i + 1}</span><div className="step-b">{step}</div></li>
          ))}
        </ol>
        <div className="join-actions">
          <a className="btn btn-primary btn-lg" href="/auth/login?next=/start&signup=1">Create your account</a>
          <a className="morelink" href="/auth/login?next=/start">Already have an account? Sign in</a>
        </div>
      </main>
    </div>
  );
}
