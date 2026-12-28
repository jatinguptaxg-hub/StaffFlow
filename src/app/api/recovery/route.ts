import { sameOrigin } from "@/lib/request";
import {
  recoveryConfigured,
  recoveryMessage,
  requestPasswordRecovery,
  resetPassword,
} from "@/lib/recovery";
import { z } from "zod";
const attempts = new Map<string, { count: number; expires: number }>();
export async function GET() {
  return Response.json(
    { configured: recoveryConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const data = z
      .discriminatedUnion("op", [
        z.object({ op: z.literal("request"), email: z.email().max(254) }),
        z.object({
          op: z.literal("reset"),
          token: z.string().regex(/^[a-f0-9]{64}$/),
          password: z.string().min(10).max(128),
        }),
      ])
      .parse(await request.json());
    const now = Date.now();
    for (const [key, attempt] of attempts)
      if (attempt.expires <= now) attempts.delete(key);
    const key =
      data.op === "request"
        ? `email:${data.email.toLowerCase()}`
        : `token:${data.token}`;
    const prior = attempts.get(key);
    if (attempts.size >= 10000 || (prior && prior.count >= 5))
      return Response.json(
        { error: "Too many recovery attempts. Try again in 15 minutes." },
        { status: 429 },
      );
    attempts.set(key, {
      count: (prior?.count || 0) + 1,
      expires: prior?.expires || now + 900000,
    });
    if (data.op === "reset") {
      const success = await resetPassword(data.token, data.password);
      return Response.json(
        success
          ? { success: true }
          : {
              error:
                "This reset link is invalid, expired, already used, or the account no longer has access. Request a new link or contact your administrator.",
            },
        { status: success ? 200 : 400 },
      );
    }
    if (!recoveryConfigured())
      return Response.json(
        {
          error:
            "Email recovery is not configured yet. Contact your administrator.",
        },
        { status: 503 },
      );
    try {
      await requestPasswordRecovery(data.email);
    } catch {
      console.error(
        "stafflow: password recovery email delivery failed. Check email-service configuration.",
      );
    }
    return Response.json({ message: recoveryMessage });
  } catch {
    return Response.json(
      {
        error:
          "Enter a valid email, or a valid reset link and a password of 10–128 characters.",
      },
      { status: 400 },
    );
  }
}
