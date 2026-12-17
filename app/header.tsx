import Link from "next/link";
import { signOut } from "./actions";

export function Header({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
  return (
    <header>
      <Link href="/" className="brand">
        <span className="logo-chip"><img src="/logo.png" alt="Daikin TMI" /></span>
        <span className="appname">Service Agreements</span>
      </Link>
      <nav>
        <span>{name}</span>
        <span className="av" aria-hidden>{initials}</span>
        <form action={signOut} className="inline">
          <button className="lnk">Sign out</button>
        </form>
      </nav>
    </header>
  );
}
