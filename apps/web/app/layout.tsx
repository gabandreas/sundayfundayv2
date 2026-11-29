import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/shell/AppShell";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

const THEME_STORAGE_KEY = "erp_theme";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f7f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0b0e" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://erp.sundayfunday.online"),
  title: {
    default: "sunday funday | Personal Finance ERP",
    template: "%s | sunday funday",
  },
  description:
    "Desktop and mobile personal finance ERP for payroll waterfall allocation, 12-month rolling liability tracking, daily safe-to-spend pacing, and audit reporting.",
  keywords: [
    "personal finance ERP",
    "cash flow waterfall",
    "debt matrix tracker",
    "payday cycle budgeting",
    "daily spend pacing",
  ],
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    title: "sunday funday | Personal Finance ERP",
    description:
      "Payroll waterfall allocation, 12-month debt matrix, and real-time safe-to-spend cash flow control.",
    url: "https://erp.sundayfunday.online",
    siteName: "Sunday Funday ERP",
    type: "website",
    images: [
      {
        url: "/og-preview.png",
        width: 1200,
        height: 630,
        alt: "Sunday Funday ERP | Personal Finance & Cashflow Dashboard",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sunday Funday ERP | Personal Finance & Cashflow Platform",
    description:
      "Payday-cycle budgeting, 12-month credit tracking, and real-time safe-to-spend cash flow control.",
    images: ["/og-preview.png"],
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "sunday funday",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <meta name="erp-theme-key" content={THEME_STORAGE_KEY} />
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
      </head>
      <body className="h-full bg-canvas text-text-primary overflow-hidden">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
