import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["500", "700"],
});

export const metadata: Metadata = {
  title: {
    default: "Zev++ Quiz — BUILT FOR CAPABILITY",
    template: "%s | Zev++ Quiz",
  },
  description:
    "Fast, reliable, real-time multiplayer live quiz platform by Zev Codes (Zev++). BUILT FOR CAPABILITY.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-white text-slate-950 selection:bg-cyan-100 selection:text-slate-950">
        {children}
      </body>
    </html>
  );
}
