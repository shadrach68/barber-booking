/** Everything about the shop that isn't stored in the database. Edit this file to rebrand the demo. */
export const SHOP = {
  name: "Crown & Clipper",
  tagline: "Sharp cuts. Calm chairs. Zero waiting.",
  address: "12 Admiralty Way, Lekki Phase 1, Lagos",
  phone: "+234 800 000 0000",
  timeZone: "Africa/Lagos",
  currency: "NGN",
} as const;

export const STAFF = [
  { id: "tunde", name: "Tunde", role: "Master barber" },
  { id: "ife", name: "Ife", role: "Fade specialist" },
  { id: "kemi", name: "Kemi", role: "Beard & grooming" },
] as const;
export type StaffId = (typeof STAFF)[number]["id"];

/** 0 = Sunday ... 6 = Saturday. `null` means closed. Times are shop-local "HH:mm". */
export const HOURS: Record<number, { open: string; close: string } | null> = {
  0: null,
  1: { open: "09:00", close: "19:00" },
  2: { open: "09:00", close: "19:00" },
  3: { open: "09:00", close: "19:00" },
  4: { open: "09:00", close: "19:00" },
  5: { open: "09:00", close: "20:00" },
  6: { open: "10:00", close: "18:00" },
};

export const BOOKING_RULES = {
  /** Start times are offered on this grid, in minutes. */
  slotStepMin: 30,
  /** Customers can't book closer to the start than this. */
  minLeadMin: 60,
  /** How far ahead the calendar goes. */
  maxDaysAhead: 30,
  /** An unpaid booking holds its slot for this long. */
  holdMin: 15,
  /** Deposit as a share of the price, with a floor (kobo). */
  depositPercent: 30,
  depositMinKobo: 100_000,
  /** Free cancellation up to this many hours before the appointment. */
  freeCancelHours: 24,
} as const;

export const DEFAULT_SERVICES = [
  { id: "classic-cut", name: "Classic haircut", description: "Scissor or clipper cut, neck shave and style.", priceKobo: 500_000, durationMin: 30 },
  { id: "skin-fade", name: "Skin fade", description: "Precision fade blended to the skin, finished with a line-up.", priceKobo: 700_000, durationMin: 60 },
  { id: "beard-shape", name: "Beard trim & shape", description: "Defined edges, balanced length and a warm towel finish.", priceKobo: 400_000, durationMin: 30 },
  { id: "cut-and-beard", name: "Haircut + beard", description: "Our classic cut paired with a full beard shape-up.", priceKobo: 1_000_000, durationMin: 60 },
  { id: "hot-shave", name: "Hot towel shave", description: "Traditional straight-razor shave with hot towels.", priceKobo: 600_000, durationMin: 30 },
  { id: "kids-cut", name: "Kids' cut (under 12)", description: "Patient, quick and tidy.", priceKobo: 350_000, durationMin: 30 },
] as const;
