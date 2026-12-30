import React, { useEffect, useState } from "react";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classNames from "classnames";

// Three placements of the hide/show button, to be compared on the dev site. Once one is picked,
// the other two, the switcher and this comment go.
//   a: last control of the player row
//   b: at the right edge of the window, in the empty space beside the player row
//   c: a tab on the top edge of the player, at the right edge of the window
export type ToggleVariant = "a" | "b" | "c";

const VARIANTS: ToggleVariant[] = ["a", "b", "c"];
const DEFAULT_VARIANT: ToggleVariant = "b";
const STORAGE_KEY = "tlis-player-toggle";

// right padding the player row needs so that the button does not sit on its controls
export const rowPadding: Record<ToggleVariant, string> = {
   a: "pr-16",
   b: "max-[1383px]:pr-16",
   c: "",
};

// the right edge of the player row: the row is at most 1280px wide with 12px of padding
const ROW_RIGHT = "max(12px, calc(50% - 628px))";

/** The placement in use; `?btn=a|b|c` or the switcher choose another, kept in this browser. */
export function useToggleVariant() {
   const [variant, setVariant] = useState<ToggleVariant>(DEFAULT_VARIANT);
   const [isDevSite, setIsDevSite] = useState(false);

   useEffect(() => {
      const host = window.location.hostname;
      if (!host.startsWith("web-dev.") && host !== "localhost") return;
      setIsDevSite(true);
      const asked = new URLSearchParams(window.location.search).get("btn");
      const wanted = VARIANTS.find((v) => v === (asked ?? localStorage.getItem(STORAGE_KEY)));
      if (wanted) {
         setVariant(wanted);
         localStorage.setItem(STORAGE_KEY, wanted);
      }
   }, []);

   const choose = (next: ToggleVariant) => {
      setVariant(next);
      localStorage.setItem(STORAGE_KEY, next);
   };

   return { variant, choose, isDevSite };
}

interface PlayerToggleProps {
   variant: ToggleVariant;
   isVisible: boolean;
   onClick: () => void;
   /** height of the open "recently played" panel, which the tab has to sit on */
   queueHeight: number;
}

/**
 * The tab (c) belongs inside the player, so it moves with it. The round button (a, b) belongs
 * outside: it stays on screen when the player slides away, gliding to the corner in step with it.
 */
export const PlayerToggle: React.FC<PlayerToggleProps> = ({ variant, isVisible, onClick, queueHeight }) => {
   const isTab = variant === "c";

   const style: React.CSSProperties = isTab
      ? { right: "16px", bottom: `calc(100% + ${queueHeight}px)` }
      : isVisible
         ? { right: variant === "a" ? ROW_RIGHT : "16px", bottom: "20px" }
         : { right: "16px", bottom: "12px" };

   return (
      <button
         type="button"
         aria-label={isVisible ? "Hide player" : "Show player"}
         aria-expanded={isVisible}
         onClick={onClick}
         style={style}
         className={classNames(
            "flex items-center justify-center cursor-pointer text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white",
            isTab
               ? "absolute w-14 h-6 rounded-t-lg bg-[#d43c4a] text-sm"
               : "fixed z-20 w-10 h-10 rounded-full text-lg transition-[right,bottom,background-color] duration-300 ease-in-out",
            !isTab && (isVisible ? "bg-white/10 hover:bg-white/20" : "bg-[#d43c4a] shadow-lg")
         )}
      >
         <FontAwesomeIcon
            icon={faChevronDown}
            className={classNames("transition-transform duration-300 ease-in-out", { "rotate-180": !isVisible })}
         />
      </button>
   );
};

/** Dev site only. */
export const VariantSwitcher: React.FC<{ variant: ToggleVariant; choose: (v: ToggleVariant) => void; isVisible: boolean }> = ({ variant, choose, isVisible }) => (
   <div
      className="fixed left-2 z-20 flex items-center gap-1 rounded-md bg-black/80 p-1 text-xs text-white transition-[bottom] duration-300 ease-in-out"
      style={{ bottom: isVisible ? "96px" : "12px" }}
   >
      <span className="px-1 text-gray-400">dev</span>
      {VARIANTS.map((v) => (
         <button
            key={v}
            type="button"
            aria-pressed={v === variant}
            onClick={() => choose(v)}
            className={classNames("w-7 h-7 rounded uppercase", v === variant ? "bg-[#d43c4a]" : "hover:bg-white/20")}
         >
            {v}
         </button>
      ))}
   </div>
);
