"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStoredString } from "@/lib/useStored";

const links = [
  { href: "/", label: "🎁 ห้องสุ่มรางวัล" },
  { href: "/employees", label: "👥 รายชื่อพนักงาน" },
  { href: "/prizes", label: "🎀 งาน & ของรางวัล" },
  { href: "/winners", label: "🏆 ผู้โชคดี" },
  { href: "/dashboard", label: "📊 Dashboard" },
  { href: "/sounds", label: "🔊 เสียง" },
];

export default function Nav() {
  const path = usePathname();
  const [theme, setTheme] = useStoredString("ld_theme", "dark");
  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    if (next === "light") document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
  };
  if (path === "/login") return null;
  return (
    <nav className="relative z-20 flex flex-wrap items-center gap-2 px-4 py-3 print:hidden">
      <Link href="/" className="mr-4 flex items-center gap-2" title="Dongjin Electronics Co., Ltd.">
        <Image src="/logo.png" alt="Dongjin Electronics" width={40} height={40} priority className="size-10" />
        <span className="flex flex-col leading-tight">
          <span className="text-xl font-bold text-gold">Lucky Draw</span>
          <span className="text-[11px] text-white/50">Dongjin Electronics Co., Ltd.</span>
        </span>
      </Link>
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
      <button
        className="ml-auto rounded-full px-4 py-1.5 text-sm text-white/70 transition hover:bg-white/10"
        onClick={toggleTheme}
        title="สลับธีมสี"
      >
        {theme === "light" ? "🌙 ธีมมืด" : "☀️ ธีมสว่าง"}
      </button>
    </nav>
  );
}
