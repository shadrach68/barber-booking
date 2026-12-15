import { fail, json, readJson, requireAdmin } from "@/lib/api";
import { getRepo } from "@/lib/db";
import { flattenErrors, serviceSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  return json({ services: await getRepo().listServices() });
}

export async function PUT(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  let body: unknown;
  try { body = await readJson(request); } catch { return fail(400, "bad_request", "Invalid request."); }
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) return fail(400, "invalid", "Please check the highlighted fields.", { errors: flattenErrors(parsed.error) });
  await getRepo().upsertService(parsed.data);
  return json({ service: parsed.data });
}

export async function DELETE(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[a-z0-9-]{2,40}$/.test(id)) return fail(400, "invalid", "Invalid service.");
  await getRepo().deleteService(id);
  return json({ ok: true });
}
