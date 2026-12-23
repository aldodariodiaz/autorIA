"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", nombre: "Inicio", activo: (p: string) => p === "/" || p.startsWith("/contenidos") },
  { href: "/calendario", nombre: "Calendario", activo: (p: string) => p.startsWith("/calendario") },
  { href: "/uso", nombre: "Uso", activo: (p: string) => p.startsWith("/uso") },
  { href: "/conexiones", nombre: "Conexiones", activo: (p: string) => p.startsWith("/conexiones") },
];

/** Menú único del panel: barra superior en escritorio y pestañas abajo en el celular. */
export function Menu() {
  const ruta = usePathname();
  if (ruta.startsWith("/sin-acceso")) return null;
  return (
    <header className="menu">
      <div className="menu-interior">
        <Link href="/" className="menu-marca">
          Autor<span>IA</span>
        </Link>
        <nav className="menu-links" aria-label="Principal">
          {ITEMS.map((i) => (
            <Link key={i.href} href={i.href} className={i.activo(ruta) ? "activo" : undefined} aria-current={i.activo(ruta) ? "page" : undefined}>
              {i.nombre}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
