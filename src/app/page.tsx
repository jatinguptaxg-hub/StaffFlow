import Workspace from "@/components/Workspace";
import { getSessionUser } from "@/lib/session";
import { redirect } from "next/navigation";
export default async function Page() {
  const user = await getSessionUser({ allowPlatformOwner: true });
  if (user?.platformOwner) redirect("/platform");
  return <Workspace />;
}
