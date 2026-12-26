import { Icon } from "@/components/ui";

export const metadata = { title: "Download everything · Spaces" };

export default function Export() {
  return <div className="settings-sec">
    <p>Your profile, topics, notes and skills, as Markdown files in a zip.</p>
    <a className="btn btn-primary" href="/space/export" download><Icon name="download" size={16} />Download .zip</a>
  </div>;
}
