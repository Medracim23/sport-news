import type { Metadata } from "next";
import Script from "next/script";
import "@fontsource-variable/cairo";
import "./globals.css";
import { siteConfig } from "@/config/site";
import { getSiteUrl } from "@/lib/site-url";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CookieConsent } from "@/components/cookie-consent";
import { todayArabicLong } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = await getSiteUrl();
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: `${siteConfig.name} | أخبار الكرة الجزائرية والأفريقية، المواعيد والترتيب`,
      template: `%s | ${siteConfig.name}`,
    },
    description: siteConfig.description,
    applicationName: siteConfig.name,
    keywords: [
      "أخبار الكرة الجزائرية",
      "الرابطة الأولى موبيليس",
      "ترتيب الدوري الجزائري",
      "مباريات اليوم",
      "دوري أبطال أفريقيا",
      "مولودية الجزائر",
      "شباب بلوزداد",
      "شبيبة القبائل",
      "معدات كرة القدم",
    ],
    alternates: {
      canonical: "/",
      types: {
        "application/rss+xml": [{ url: "/feed.xml", title: `أخبار ${siteConfig.name} (RSS)` }],
      },
    },
    openGraph: {
      type: "website",
      locale: siteConfig.defaultLocale,
      siteName: siteConfig.name,
      title: `${siteConfig.name} — ${siteConfig.tagline}`,
      description: siteConfig.description,
      images: [{ url: "/images/news/derby-stadium-lights.jpg", width: 1200, height: 630, alt: siteConfig.name }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${siteConfig.name} — ${siteConfig.tagline}`,
      description: siteConfig.description,
      images: ["/images/news/derby-stadium-lights.jpg"],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    ...(siteConfig.googleSiteVerification
      ? { verification: { google: siteConfig.googleSiteVerification } }
      : {}),
    ...(siteConfig.adsenseClientId.startsWith("ca-pub-")
      ? { other: { "google-adsense-account": siteConfig.adsenseClientId } }
      : {}),
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const siteUrl = await getSiteUrl();
  const jsonLdOrg = {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: siteConfig.name,
    url: siteUrl,
  };

  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-screen flex-col antialiased">
        {siteConfig.adsenseClientId.startsWith("ca-pub-") && (
          <Script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${siteConfig.adsenseClientId}`}
            crossOrigin="anonymous"
            strategy="afterInteractive"
          />
        )}
        <Header todayLabel={todayArabicLong()} />
        <main className="flex-1">{children}</main>
        <Footer />
        <CookieConsent />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdOrg).replace(/</g, "\\u003c") }}
        />
      </body>
    </html>
  );
}
