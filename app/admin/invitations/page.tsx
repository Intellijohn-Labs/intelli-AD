import { redirect } from "next/navigation";

/** The built-in designs now live in the unified library at /admin/templates; old links and bookmarks land there. */
export default function InvitationTemplatesRedirect() {
  redirect("/admin/templates");
}
