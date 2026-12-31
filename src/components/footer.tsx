"use client"; // Pridajte, ak Footer nepoužívate výhradne v serverových komponentoch

import Link from "next/link";
import Socials, { CustomPlaylistIcon1 } from "./socials";
import { faSpotify, faMixcloud, faSoundcloud, faYoutube } from "@fortawesome/free-brands-svg-icons";
import { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { useTranslations, useLocale } from "next-intl";

// Custom playlist icon definition zostáva nezmenená
export const CustomPlaylistIcon: IconDefinition = {
   icon: [
      24, 24, [], "e001",
      "M2.25 6C2.25 5.58579 2.58579 5.25 3 5.25H21C21.4142 5.25 21.75 5.58579 21.75 6C21.75 6.41421 21.4142 6.75 21 6.75H3C2.58579 6.75 2.25 6.41421 2.25 6ZM2.25 10C2.25 9.58579 2.58579 9.25 3 9.25H21C21.4142 9.25 21.75 9.58579 21.75 10C21.75 10.4142 21.4142 10.75 21 10.75H3C2.58579 10.75 2.25 10.4142 2.25 10ZM2.25 14C2.25 13.5858 2.58579 13.25 3 13.25H11C11.4142 13.25 11.75 13.5858 11.75 14C11.75 14.4142 11.4142 14.75 11 14.75H3C2.58579 14.75 2.25 14.4142 2.25 14ZM2.25 18C2.25 17.5858 2.58579 17.25 3 17.25H11C11.4142 17.25 11.75 17.5858 11.75 18C11.75 18.4142 11.4142 18.75 11 18.75H3C2.58579 18.75 2.25 18.4142 2.25 18Z M18.875 14.1184C20.5288 15.0733 21.3558 15.5507 21.4772 16.2395C21.5076 16.4118 21.5076 16.5882 21.4772 16.7605C21.3558 17.4493 20.5288 17.9267 18.875 18.8816C17.2212 19.8364 16.3942 20.3138 15.737 20.0746C15.5725 20.0148 15.4199 19.9266 15.2858 19.8141C14.75 19.3645 14.75 18.4097 14.75 16.5C14.75 14.5903 14.75 13.6355 15.2858 13.1859C15.4199 13.0734 15.5725 12.9852 15.737 12.9254C16.3942 12.6862 17.2212 13.1636 18.875 14.1184Z"
   ],
   prefix: "fas",
   iconName: "function"
};

const Footer = () => {
   const t = useTranslations("Footer");
   const locale = useLocale();

   return (
      <footer className="bg-[#0b0b0b] text-gray-100 w-full mt-auto">
         <div className="max-w-7xl mx-auto px-6 py-12">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-8">
               {/* Brand / About */}
               <div className="pr-0 md:pr-12 lg:pr-20">
                  <Link href={`/${locale}`} className="inline-block">
                     <h2 className="text-2xl font-argentumSansBold tracking-tight">Radio TLIS</h2>
                  </Link>
                  <p className="font-argentumSansLight mt-3 text-sm text-gray-400 max-w-sm">
                     {t('description')}
                  </p>
               </div>

               {/* Column: Explore */}
               <div>
                  <h3 className="text-sm font-argentumSansBold mb-3 text-gray-200">{t('explore.title')}</h3>
                  <ul className="font-argentumSansLight space-y-2 text-sm text-gray-400">
                     <li><Link href={`/${locale}`} className="hover:text-white">{t('explore.home')}</Link></li>
                     <li><Link href={`/${locale}/program`} className="hover:text-white">{t('explore.program')}</Link></li>
                     <li><Link href={`/${locale}/relacie`} className="hover:text-white">{t('explore.shows')}</Link></li>
                     {/* <li><Link href="https://www.radia.sk/radia/tlis/playlist" target="_blank" className="hover:text-white">{t('explore.playlist')}</Link></li> */}
                  </ul>
               </div>

               {/* Column: About Radio */}
               <div>
                  <h3 className="text-sm font-argentumSansBold mb-3 text-gray-200">{t('about.title')}</h3>
                  <ul className="font-argentumSansLight space-y-2 text-sm text-gray-400">
                     <li><Link href={`/${locale}/o-radiu`} className="hover:text-white">{t('about.whoWeAre')}</Link></li>
                     <li><Link href={`/${locale}/dve-percenta`} className="hover:text-white">{t('about.twoPercent')}</Link></li>
                  </ul>
               </div>

               {/* Column: Legal */}
               <div className="flex flex-col md:items-start">
                  <h3 className="text-sm font-argentumSansBold mb-3 text-gray-200">{t('legal.title')}</h3>
                  <ul className="font-argentumSansLight space-y-2 text-sm text-gray-400 mb-4">
                     <li><Link href={`/${locale}/gdpr`} className="hover:text-white">{t('legal.gdpr')}</Link></li>
                     <li><Link href={`/${locale}/tos`} className="hover:text-white">{t('legal.tos')}</Link></li>
                  </ul>
               </div>

               {/* Column: Contact */}
               <div className="flex flex-col md:items-start">
                  <h3 className="text-sm font-argentumSansBold mb-3 text-gray-200">{t('contact.title')}</h3>
                  <ul className="font-argentumSansLight space-y-2 text-sm text-gray-400 mb-4">
                     <li><Link href="mailto:radio@tlis.sk" className="hover:text-white">radio@tlis.sk</Link></li>
                     <li><Link href="mailto:media@tlis.sk" className="hover:text-white">media@tlis.sk</Link></li>
                     <li><Link href="mailto:sef@tlis.sk" className="hover:text-white">sef@tlis.sk</Link></li>
                  </ul>
               </div>
            </div>

            {/* Socials */}
            <div className="mt-6 md:mt-8">
               <div className="flex justify-center md:justify-end">
                  <Socials mobile={'both'}
                     additionalLinks={[
                        { icon: faYoutube, url: "https://youtube.com/@radiotlis" },
                        { icon: faSpotify, url: "https://open.spotify.com/user/radiotlis" },
                        { icon: faSoundcloud, url: "https://soundcloud.com/radiotlis" },
                        { icon: faMixcloud, url: "https://mixcloud.com/radiotlis" },
                        // the playlist on radia.sk: down here only, not in the header
                        { icon: CustomPlaylistIcon1, url: "https://radia.sk/radia/tlis/playlist" }
                     ]} />
               </div>
            </div>

            <div className="mt-8 border-t border-gray-800 pt-6">
               <div className="flex flex-col md:flex-row items-center justify-between gap-3">
                  <p className="text-sm text-gray-500">
                     © {new Date().getFullYear()} Radio TLIS. {t('rights')} | <a href="https://webenta.sk" className="hover:underline">Webové služby Webenta</a>
                  </p>
                  <p className="text-sm text-gray-500 italic">strictly alternative</p>
               </div>
            </div>
         </div>
      </footer>
   );
}
export default Footer;