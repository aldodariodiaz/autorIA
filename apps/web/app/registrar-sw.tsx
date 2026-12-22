"use client";

import { useEffect } from "react";

/** Registra el service worker (requisito para instalar la PWA). */
export function RegistrarSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
