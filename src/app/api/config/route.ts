import { BOOKING_RULES, HOURS, SHOP, STAFF } from "@/lib/config";
import { getRepo } from "@/lib/db";
import { fail, json } from "@/lib/api";
import { getPaymentProvider } from "@/lib/payments";

export async function GET() {
  try {
    const repo = getRepo();
    const [services, closures] = await Promise.all([repo.listServices(), repo.listClosures()]);
    return json({
      shop: { name: SHOP.name, address: SHOP.address, phone: SHOP.phone, timeZone: SHOP.timeZone },
      staff: STAFF, hours: HOURS, closures,
      services: services.filter((s) => s.active),
      rules: BOOKING_RULES,
      payments: getPaymentProvider()?.name ?? null,
    });
  } catch (error) {
    console.error("config failed", error);
    return fail(503, "unavailable", "Booking is temporarily unavailable.");
  }
}
