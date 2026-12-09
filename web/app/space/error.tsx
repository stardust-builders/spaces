"use client";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export default function SpaceError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="center-page"><div className="box">
      <span className="empty-icon"><Icon name="alert" size={22} /></span>
      <h1>Something went <em>sideways</em></h1>
      <p>We couldn&apos;t load this page. Your space is safe; nothing was lost.</p>
      <div className="row"><button className="btn btn-primary" onClick={reset}>Try again</button><Link className="btn btn-secondary" href="/space">Go to your space</Link></div>
    </div></div>
  );
}
