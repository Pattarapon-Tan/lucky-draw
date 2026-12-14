import type { Metadata } from "next";
import { Kanit } from "next/font/google";
import Nav from "@/components/Nav";
import "./globals.css";

const kanit = Kanit({
  variable: "--font-kanit",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Lucky Draw: สุ่มรายชื่อจับรางวัล",
  description: "ระบบสุ่มรายชื่อพนักงานเพื่อจับของรางวัล",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${kanit.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* ตั้งธีมก่อนวาดหน้า กันหน้ากะพริบสลับสี */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("ld_theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}` }} />
      </head>
      <body className="min-h-full flex flex-col">
        <div className="bg-orbs" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <Nav />
        <main className="relative flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
