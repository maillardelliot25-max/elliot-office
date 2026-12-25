import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { getSite } from "@/lib/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  return {
    title: site.metaTitle,
    description: site.metaDescription,
    icons: site.logoImage ? { icon: site.logoImage } : undefined,
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const site = await getSite();
  const theme = { "--brand": site.primary, "--accent": site.accent, "--background": site.pageBg } as React.CSSProperties;
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      style={theme}
    >
      <body className="flex min-h-full flex-col text-slate-900" style={{ background: "var(--background)" }}>
        <header className="border-b border-slate-200 bg-white" style={{ borderTop: "4px solid var(--brand)" }}>
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
              {site.logoImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={site.logoImage} alt={site.brandName} className="h-8 w-auto" />
              ) : (
                <span className="text-xl">{site.logoEmoji}</span>
              )}
              <span>{site.brandName}</span>
            </Link>
            <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
              <Link href="/beaches" className="hover:text-slate-900">
                Book a beach day
              </Link>
              <Link href="/admin" className="hover:text-slate-900">
                Admin
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
        <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-400">
          {site.footerText}
          {site.contactPhone ? <span className="ml-2">· Call {site.contactPhone}</span> : null}
        </footer>
      </body>
    </html>
  );
}
