import { getSessionUser } from "@/lib/session";
import { redirect } from "next/navigation";
import Platform from "@/components/Platform";
export default async function Page() {
  const user = await getSessionUser({ allowPlatformOwner: true });
  if (!user) redirect("/login");
  if (!user.platformOwner) redirect("/");
  return <Platform />;
}
