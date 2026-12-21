"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    adsbygoogle?: Record<string, unknown>[];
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
  const isValidClient = /^ca-pub-\d{10,}$/.test(clientId);
  const cleanSlot = (slotId || "").replace(/\D/g, "");

  useEffect(() => {
    if (!isValidClient || !cleanSlot) return;
    if (pushedRef.current) return;
    try {
      if (typeof window !== "undefined" && window.adsbygoogle) {
        window.adsbygoogle.push({});
        pushedRef.current = true;
      }
    } catch {
      // تجاهل أي خطأ متعلق بمانع الإعلانات حتى لا يتعطل الموقع
    }
  }, [isValidClient, cleanSlot]);

  if (!isValidClient || !cleanSlot) return null;

  return (
    <ins
      className="adsbygoogle"
      style={{ display: "block" }}
      data-ad-client={clientId}
      data-ad-slot={cleanSlot}
      data-ad-format={format}
      data-full-width-responsive="true"
    />
  );
}
