"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "🎁 ห้องสุ่มรางวัล" },
  { href: "/employees", label: "👥 รายชื่อพนักงาน" },
  { href: "/prizes", label: "🎀 งาน & ของรางวัล" },
  { href: "/winners", label: "🏆 ผู้โชคดี" },
  { href: "/sounds", label: "🔊 เสียง" },
];

export default function Nav() {
  const path = usePathname();
  if (path === "/login") return null;
  return (
    <nav className="relative z-20 flex flex-wrap items-center gap-2 px-4 py-3 print:hidden">
      <span className="mr-4 text-xl font-bold text-gold">✨ Lucky Draw</span>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`rounded-full px-4 py-1.5 text-sm transition ${
            path === l.href ? "bg-white/15 text-gold-200" : "text-white/70 hover:bg-white/10"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
