import { fail, json, readJson, requireAdmin } from "@/lib/api";
import { getRepo } from "@/lib/db";
import { isDateString } from "@/lib/time";

export async function GET(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  return json({ closures: await getRepo().listClosures() });
}

export async function POST(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  let date = "";
  try { date = String((await readJson(request) as { date?: string } | null)?.date ?? ""); } catch { return fail(400, "bad_request", "Invalid request."); }
  if (!isDateString(date)) return fail(400, "invalid", "Pick a valid date.");
  await getRepo().addClosure(date);
  return json({ closures: await getRepo().listClosures() });
}

export async function DELETE(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!isDateString(date)) return fail(400, "invalid", "Pick a valid date.");
  await getRepo().removeClosure(date);
  return json({ closures: await getRepo().listClosures() });
}
