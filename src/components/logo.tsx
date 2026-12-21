import { siteConfig } from "@/config/site";

export function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="16" fill="#0b3d2e" />
      <path
        d="M12 46V24l10-8 10 8 10-8 10 8v22"
        stroke="#34d399"
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M21 46V29m11 17V29m11 17V29" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" opacity="0.9" />
      <circle cx="32" cy="17" r="4.5" fill="#fbbf24" />
    </svg>
  );
}

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <LogoMark size={44} />
      <span className="flex flex-col leading-tight">
        <span className={`text-2xl font-black tracking-tight ${dark ? "text-white" : "text-brand-950"}`}>
          {siteConfig.name}
        </span>
        <span className={`text-[11px] font-semibold ${dark ? "text-emerald-300" : "text-emerald-700"}`}>
          {siteConfig.tagline}
        </span>
      </span>
    </span>
  );
}
