import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Harmonogram from "@/components/harmonogram/Harmonogram";
import { alternatesFor, pageUrl } from "@/lib/seo";
import { toOgLocale } from "@/navigation";
import { getSchedule, WEEKS } from "@/services/schedule";

interface PageProps {
   params: Promise<{ locale: string }>;
   searchParams: Promise<{ week?: string | string[] }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
   const { locale } = await params;
   const t = await getTranslations({ locale, namespace: "Harmonogram" });
   return {
      title: t("metaTitle"),
      description: t("metaDescription"),
      alternates: alternatesFor(`/harmonogram`),
      openGraph: { title: t("metaTitle"), description: t("metaDescription"), url: pageUrl(`/harmonogram`), siteName: "Radio TLIS", locale: toOgLocale(locale) },
   };
}

export default async function Page({ params, searchParams }: PageProps) {
   const { locale } = await params;
   const t = await getTranslations({ locale, namespace: "Harmonogram" });
   const week = Math.min(WEEKS - 1, Math.max(0, Math.floor(Number((await searchParams).week)) || 0));
   const schedule = await getSchedule(week);

   return (
      <div className="mx-[calc(50%-50vw)]">
         <div className="max-w-[1920px] mx-auto px-4 md:px-8 lg:px-16 xl:px-24 text-left text-white">
            <h1 className="text-4xl font-semibold mb-6">
               <span className="text-[#d43c4a] italic text-[1.2em] mr-2">TLIS</span>
               {t("heading")}
            </h1>
            {schedule ? <Harmonogram schedule={schedule} week={week} weeks={WEEKS} now={Date.now()} /> : <p className="rounded-lg bg-[#1c1c1c] p-6 text-gray-300">{t("unavailable")}</p>}
         </div>
      </div>
   );
}

export const dynamic = "force-dynamic";
