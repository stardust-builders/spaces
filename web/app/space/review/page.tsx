import { redirect } from "next/navigation";

// Review is gone: Spaces is hands-off. What agents save is used as-is; you can still edit or forget any note.
export default function Review() {
  redirect("/space");
}
