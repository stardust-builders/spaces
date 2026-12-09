"use client";
import Link from "next/link";

export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="center-page" style={{ minHeight: "100vh" }}><div className="box">
      <Link className="logo" href="/"><i />Spaces</Link>
      <h1 style={{ marginTop: 24 }}>Something went <em>sideways</em></h1>
      <p>Please try again. If it keeps happening, sign out and back in.</p>
      <div className="row"><button className="btn btn-primary" onClick={reset}>Try again</button><Link className="btn btn-secondary" href="/">Home</Link></div>
    </div></div>
  );
}
