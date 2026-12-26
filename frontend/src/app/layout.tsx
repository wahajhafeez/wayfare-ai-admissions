import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { DemoBanner } from "@/components/layout/demo-banner";
import "./globals.css";

// Inter for everything (display weight for headings), JetBrains Mono for data labels.
const sans = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Wayfare", template: "%s · Wayfare" },
  description: "Your admissions journey, mapped.",
};

// Applies the visitor's saved theme before the first paint so a dark page never flashes light.
// Only ever sets data-theme to "light" or "dark"; anything else in storage is ignored.
const THEME_INIT = `try{var t=localStorage.getItem("wf-theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <DemoBanner />
        {children}
      </body>
    </html>
  );
}
