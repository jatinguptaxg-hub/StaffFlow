"use server";
import { getSessionUser } from "@/lib/session";
import { mutate } from "@/lib/workforce";
export async function submitTimesheet(formData: FormData) {
  const u = await getSessionUser();
  if (!u) return { error: "Unauthorized." };
  try {
    await mutate(u, "timesheet", {
      date: formData.get("date"),
      hours: formData.get("hours"),
      notes: formData.get("notes") || "",
      projectId: null,
    });
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Unable to save." };
  }
}
