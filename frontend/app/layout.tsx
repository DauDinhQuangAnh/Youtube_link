import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FastVideo Downloader",
  description: "Local MVP video downloader powered by yt-dlp.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

