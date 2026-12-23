import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Menu } from "./menu";
import { RegistrarSW } from "./registrar-sw";
import "./globals.css";

export const metadata: Metadata = {
  title: "AutorIA",
  robots: { index: false, follow: false },
  applicationName: "AutorIA",
  appleWebApp: { capable: true, title: "AutorIA", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = { themeColor: "#0F3D36", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        {/* use-credentials: detrás de Cloudflare Access el manifest necesita la cookie de sesión. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body>
        <Menu />
        {children}
        <RegistrarSW />
      </body>
    </html>
  );
}
