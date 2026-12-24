"use client";
import Link from "next/link";

export default function RootError() {
  return (
    <div className="center-page" style={{ minHeight: "100vh" }}><div className="box">
      <Link className="logo" href="/"><i />Spaces</Link>
      <h1 style={{ marginTop: 24 }}>Something went <em>sideways</em></h1>
      <p>Please try again. If you use your own Postgres, check its status or open <a href="/settings/storage">Storage &amp; privacy</a>.</p>
      <div className="row"><button className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button><Link className="btn btn-secondary" href="/">Home</Link></div>
    </div></div>
  );
}
