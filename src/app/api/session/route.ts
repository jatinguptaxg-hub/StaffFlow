import { getSessionUser } from "@/lib/session";
export async function GET() {
  const user = await getSessionUser({ allowPlatformOwner: true });
  return Response.json(
    { authenticated: !!user },
    { status: user ? 200 : 401, headers: { "Cache-Control": "no-store" } },
  );
}
