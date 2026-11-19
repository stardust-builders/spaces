import { Card, CardHeader, Icon } from "@/components/ui";

export const metadata = { title: "Export · Spaces" };

export default function Export() {
  return (
    <Card className="settings-sec" aria-labelledby="e-h">
      <CardHeader title={<span id="e-h">Export your space</span>} />
      <div className="card-b">
        <p>Download everything as plain Markdown files in a zip: your profile, every topic (overview, notes and pages) and your skills. Each file notes its version and whether you confirmed it. It&apos;s yours to keep, anytime.</p>
        <a className="btn btn-primary" href="/space/export" download><Icon name="download" size={16} />Download .zip</a>
      </div>
    </Card>
  );
}
