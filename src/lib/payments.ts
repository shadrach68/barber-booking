import { createHmac, timingSafeEqual } from "node:crypto";

export type Verification = { status: "success" | "failed" | "pending"; amountKobo: number; currency: string };

export interface PaymentProvider {
  name: "paystack" | "demo";
  initialize(input: { reference: string; email: string; amountKobo: number; callbackUrl: string; metadata: Record<string, string> }): Promise<{ checkoutUrl: string }>;
  /** Always asks the provider; never trusts what the browser says. */
  verify(reference: string): Promise<Verification>;
}

export class PaymentError extends Error {}

export class PaystackProvider implements PaymentProvider {
  name = "paystack" as const;
  constructor(private secret: string, private baseUrl = "https://api.paystack.co") {}

  private async call(path: string, init?: RequestInit) {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.secret}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new PaymentError("The payment service could not be reached.");
    }
    const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: Record<string, unknown> } | null;
    if (!res.ok || !json?.status || !json.data) throw new PaymentError(json?.message ?? "The payment service refused the request.");
    return json.data;
  }

  async initialize(i: Parameters<PaymentProvider["initialize"]>[0]) {
    const data = await this.call("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({ email: i.email, amount: i.amountKobo, currency: "NGN", reference: i.reference, callback_url: i.callbackUrl, metadata: i.metadata }),
    });
    return { checkoutUrl: String(data.authorization_url) };
  }

  async verify(reference: string): Promise<Verification> {
    const data = await this.call(`/transaction/verify/${encodeURIComponent(reference)}`);
    const status = data.status === "success" ? "success" : data.status === "failed" || data.status === "abandoned" ? "failed" : "pending";
    return { status, amountKobo: Number(data.amount), currency: String(data.currency) };
  }
}

/** For demos with no Paystack account. Checkout is a clearly labelled fake page; nothing is ever charged. */
export class DemoProvider implements PaymentProvider {
  name = "demo" as const;
  async initialize(i: Parameters<PaymentProvider["initialize"]>[0]) {
    const url = new URL(i.callbackUrl);
    return { checkoutUrl: `${url.origin}/pay/demo?ref=${encodeURIComponent(i.reference)}` };
  }
  // A return visit proves nothing in demo mode: only the explicit "Pay" button confirms.
  async verify(): Promise<Verification> { return { status: "pending", amountKobo: 0, currency: "NGN" }; }
}

export function getPaymentProvider(env: NodeJS.ProcessEnv = process.env): PaymentProvider | null {
  if (env.PAYSTACK_SECRET_KEY) return new PaystackProvider(env.PAYSTACK_SECRET_KEY);
  if (env.DEMO_PAYMENTS === "1") return new DemoProvider();
  return null;
}

/** Paystack signs the raw webhook body with HMAC-SHA512 using your secret key. */
export function validWebhookSignature(rawBody: string, signature: string | null, secret: string) {
  if (!signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
