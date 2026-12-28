"use server";
import { getSessionUser } from "@/lib/session";
import { mutate } from "@/lib/workforce";
export async function submitLeaveRequest(formData: FormData) {
  const u = await getSessionUser();
  if (!u) return { error: "Unauthorized." };
  try {
    await mutate(u, "leave", {
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
      type: formData.get("type"),
      reason: formData.get("reason") || "",
    });
    return { success: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Unable to save." };
  }
}
