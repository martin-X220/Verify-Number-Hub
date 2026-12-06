const BASE = "https://5sim.net/v1";

export class FiveSimError extends Error {}

async function call(path: string, auth: boolean, retries: number): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (auth) {
    const key = process.env["FIVESIM_API_KEY"];
    if (!key) throw new FiveSimError("5sim API key missing/invalid. Add FIVESIM_API_KEY in Secrets.");
    headers["Authorization"] = `Bearer ${key}`;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${BASE}${path}`, { headers, signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      let body: unknown = text;
      try { body = JSON.parse(text); } catch { /* 5sim may send plain text errors. */ }
      if (!res.ok) {
        if (res.status >= 500) throw new Error(typeof body === "string" && body ? body : `5sim error ${res.status}`);
        throw new FiveSimError(typeof body === "string" && body ? body : `5sim error ${res.status}`);
      }
      if (typeof body === "string") throw new FiveSimError(body || "5sim returned an invalid response");
      return body;
    } catch (error) {
      if (attempt >= retries || error instanceof FiveSimError) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}

// Read calls can safely retry. Purchase requests deliberately never retry automatically.
export const fivesim = {
  profile: () => call("/user/profile", true, 2) as Promise<{ balance?: number; email?: string }>,
  products: () => call("/guest/products", false, 2) as Promise<unknown>,
  catalog: () => call("/guest/prices", false, 2) as Promise<import("@/lib/fivesim-catalog").Catalog>,
  prices: (product: string) => call(`/guest/prices?product=${encodeURIComponent(product)}`, false, 2) as Promise<Record<string, Record<string, Record<string, { cost: number; count: number }>>>>,
  countryPrices: (country: string) => call(`/guest/prices?country=${encodeURIComponent(country)}`, false, 1) as Promise<import("@/lib/fivesim-catalog").Catalog>,
  allProducts: () => call("/guest/products/any/any", false, 1) as Promise<Record<string, { Category?: string }>>,
  countries: () => call("/guest/countries", false, 2) as Promise<Record<string, { iso?: Record<string, number>; text_en?: string; prefix?: Record<string, number> }>>,
  buy: (country: string, operator: string, product: string) => call(`/user/buy/activation/${encodeURIComponent(country)}/${encodeURIComponent(operator)}/${encodeURIComponent(product)}`, true, 0) as Promise<{ id?: number; phone?: string; price?: number }>,
  check: (id: string) => call(`/user/check/${id}`, true, 2) as Promise<{ status?: string; sms?: { code?: string }[] }>,
  cancel: (id: string) => call(`/user/cancel/${id}`, true, 0) as Promise<{ status?: string }>,
  finish: (id: string) => call(`/user/finish/${id}`, true, 0) as Promise<{ status?: string }>,
  ban: (id: string) => call(`/user/ban/${id}`, true, 0) as Promise<{ status?: string }>,
};
