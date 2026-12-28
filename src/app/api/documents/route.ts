import { sameOrigin } from "@/lib/request";
import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { audit, isAdmin, isManager } from "@/lib/workforce";
export async function POST(request: Request) {
  const u = await getSessionUser();
  if (!u) return Response.json({ error: "Please sign in." }, { status: 401 });
  if (!sameOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  const form = await request.formData();
  const file = form.get("file");
  const title = String(form.get("title") || "").trim();
  const category = String(form.get("category") || "EMPLOYEE");
  const userId = String(form.get("userId") || u.id);
  const clientId = String(form.get("clientId") || "");
  if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024)
    return Response.json(
      { error: "Choose a file up to 5 MB." },
      { status: 400 },
    );
  if (
    !["application/pdf", "image/png", "image/jpeg", "text/plain"].includes(
      file.type,
    )
  )
    return Response.json(
      { error: "Use PDF, PNG, JPEG, or plain text." },
      { status: 400 },
    );
  if (
    !title ||
    title.length > 300 ||
    !["POLICY", "COMPANY", "EMPLOYEE", "CLIENT"].includes(category)
  )
    return Response.json(
      { error: "Enter a title and valid category." },
      { status: 400 },
    );
  if (!isAdmin(u) && (category !== "EMPLOYEE" || userId !== u.id))
    return Response.json(
      { error: "You can upload only your own employee documents." },
      { status: 403 },
    );
  if (
    category === "EMPLOYEE" &&
    !(await prisma.user.findFirst({ where: { id: userId, orgId: u.orgId } }))
  )
    return Response.json({ error: "Staff member not found." }, { status: 400 });
  if (
    category === "CLIENT" &&
    !(await prisma.client.findFirst({
      where: { id: clientId, orgId: u.orgId },
    }))
  )
    return Response.json({ error: "Client not found." }, { status: 400 });
  const doc = await prisma.document.create({
    data: {
      orgId: u.orgId,
      title,
      category,
      userId: category === "EMPLOYEE" ? userId : null,
      clientId: category === "CLIENT" ? clientId : null,
      fileName: file.name.replace(/[^a-zA-Z0-9._ -]/g, "_"),
      mimeType: file.type,
      fileData: Buffer.from(await file.arrayBuffer()),
      uploadedBy: u.id,
    },
  });
  await audit(u, "uploadDocument", title);
  return Response.json({ id: doc.id });
}
export async function GET(request: Request) {
  const u = await getSessionUser();
  if (!u) return new Response("Unauthorized", { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  const doc = await prisma.document.findFirst({
    where: { id, orgId: u.orgId },
  });
  if (
    !doc ||
    (!isAdmin(u) &&
      !["POLICY", "COMPANY"].includes(doc.category) &&
      doc.userId !== u.id &&
      !(isManager(u) && doc.category === "CLIENT"))
  )
    return new Response("Not found", { status: 404 });
  if (doc.fileData)
    return new Response(Buffer.from(doc.fileData), {
      headers: {
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${doc.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  return new Response(doc.content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="document.txt"',
      "Cache-Control": "private, no-store",
    },
  });
}
