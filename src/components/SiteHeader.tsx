import Link from "next/link";
import { Logo } from "./Logo";

export function SiteHeader() {
  return (
    <header className="absolute inset-x-0 top-0 z-20">
      <div className="shell flex h-20 items-center justify-between">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-5 text-sm">
          <a href="#services" className="hidden text-muted transition-colors hover:text-cream sm:block">Services</a>
          <a href="#team" className="hidden text-muted transition-colors hover:text-cream sm:block">Barbers</a>
          <a href="#visit" className="hidden text-muted transition-colors hover:text-cream sm:block">Visit</a>
          <Link href="/book" className="btn btn-primary btn-sm">Book now</Link>
        </nav>
      </div>
    </header>
  );
}
