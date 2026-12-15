import type { Service } from "./db/types";

/** The menu order everywhere: cheapest first, then by name. */
export const sortServices = (list: Service[]): Service[] => [...list].sort((a, b) => a.priceKobo - b.priceKobo || a.name.localeCompare(b.name));
