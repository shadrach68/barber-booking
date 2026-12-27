import Link from "next/link";
import { SHOP } from "@/lib/config";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 whitespace-nowrap" aria-label={`${SHOP.name} home`}>
      <svg viewBox="0 0 32 32" className="size-7 text-brass" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 22 7 9l6 6 3-8 3 8 6-6 3 13Z" />
        <path d="M4 26h24" />
      </svg>
      <span className="display text-lg sm:text-xl">{SHOP.name}</span>
    </Link>
  );
}
