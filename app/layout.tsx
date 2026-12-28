import type { Metadata } from "next";
import Link from "next/link";
import Providers from "@/components/Providers";
import AuthControls from "@/components/AuthControls";
import "./globals.css";

export const metadata: Metadata = {
  title: "LendLoop — Borrow what you need. Lend what you don't.",
  description: "A neighborhood tool-lending board.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <header className="top">
            <Link className="logo" href="/">🔁 LendLoop</Link>
            <nav className="row">
              <Link href="/">Tools</Link>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/admin">Admin</Link>
              <AuthControls />
            </nav>
          </header>
          <main className="container">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
