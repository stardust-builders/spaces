import { DeleteAccount } from "@/components/space/Forms";

export const metadata = { title: "Delete account · Spaces" };

export default function Account() {
  return <div className="settings-sec">
    <p>This permanently deletes your space and everything in it. <a className="textlink" href="/space/export" download>Download everything</a> first if you want a copy.</p>
    <DeleteAccount />
  </div>;
}
