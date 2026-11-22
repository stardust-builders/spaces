"use client";
import Link from "next/link";
import { ConnectGuide } from "./start/ConnectGuide";
import { useActivity } from "./LiveCheck";

export default function Onboarding() {
  const activity = useActivity();

  return (
    <div className="onb">
      <header className="onb-nav">
        <Link className="logo" href="/space"><i />Spaces</Link>
      </header>
      <main id="main" className="onb-main">
        <div className="onb-head">
          <h1>Connect an agent</h1>
          <p className="mut">Choose your app to set up Spaces.</p>
        </div>
        <ConnectGuide activity={activity} />
        <Link className="morelink onb-help" href="/docs">Need help? See the setup guide</Link>
      </main>
    </div>
  );
}
