"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdsenseUnit({
  clientId,
  slotId,
  format = "auto",
}: {
  clientId: string;
  slotId?: string;
  format?: string;
}) {
  const pushedRef = useRef(false);

  useEffect(() => {
    if (pushedRef.current) return;
    try {
      if (typeof window !== "undefined" && window.adsbygoogle) {
        window.adsbygoogle.push({});
        pushedRef.current = true;
      }
    } catch {
      // تجاهل أي خطأ متعلق بمانع الإعلانات حتى لا يتعطل الموقع
    }
  }, []);

  return (
    <ins
      className="adsbygoogle"
      style={{ display: "block" }}
      data-ad-client={clientId}
      data-ad-slot={slotId || ""}
      data-ad-format={format}
      data-full-width-responsive="true"
    />
  );
}
