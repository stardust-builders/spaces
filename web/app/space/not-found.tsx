import { ButtonLink, Icon } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="center-page"><div className="box">
      <span className="empty-icon"><Icon name="search" size={22} /></span>
      <h1>Not <em>here</em></h1>
      <p>This page doesn&apos;t exist, or it was deleted. If it was deleted by mistake, an agent may still remember it; export keeps a copy of everything else.</p>
      <div className="row"><ButtonLink href="/space" variant="primary">Back to your space</ButtonLink><ButtonLink href="/space/topics" variant="secondary">All topics</ButtonLink></div>
    </div></div>
  );
}
