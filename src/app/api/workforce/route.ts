import { sameOrigin } from "@/lib/request";
import { getSessionUser } from "@/lib/session";
import { AppError, getState, mutate } from "@/lib/workforce";
import { ZodError } from "zod";
export async function GET() {
  const user = await getSessionUser();
  if (!user)
    return Response.json({ error: "Please sign in." }, { status: 401 });
  return Response.json(await getState(user), {
    headers: { "Cache-Control": "no-store" },
  });
}
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user)
    return Response.json({ error: "Please sign in." }, { status: 401 });
  try {
    const { op, data } = await request.json();
    return Response.json(await mutate(user, op, data));
  } catch (e) {
    if (e instanceof ZodError)
      return Response.json(
        {
          error: e.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; "),
        },
        { status: 400 },
      );
    if (e instanceof AppError)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof Error && "code" in e && e.code === "P2002")
      return Response.json(
        { error: "This record already exists. Check the email or period." },
        { status: 409 },
      );
    console.error(e);
    return Response.json(
      { error: "Unable to save. Please check your input and try again." },
      { status: 400 },
    );
  }
}
