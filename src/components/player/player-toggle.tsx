import React from "react";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classNames from "classnames";

interface PlayerToggleProps {
   isVisible: boolean;
   onClick: () => void;
}

/**
 * Hide/show button, the last control of the player row (the row leaves room for it with pr-16).
 * It sits outside the player, so it stays on screen when the player slides away and glides to the
 * corner in step with it.
 */
export const PlayerToggle: React.FC<PlayerToggleProps> = ({ isVisible, onClick }) => (
   <button
      type="button"
      aria-label={isVisible ? "Hide player" : "Show player"}
      aria-expanded={isVisible}
      onClick={onClick}
      // shown: the right edge of the player row, which is at most 1280px wide with 12px of padding
      style={isVisible ? { right: "max(12px, calc(50% - 628px))", bottom: "20px" } : { right: "16px", bottom: "12px" }}
      className={classNames(
         "fixed z-20 flex items-center justify-center w-10 h-10 rounded-full text-lg text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white transition-[right,bottom,background-color] duration-300 ease-in-out",
         isVisible ? "bg-white/10 hover:bg-white/20" : "bg-[#d43c4a] shadow-lg"
      )}
   >
      <FontAwesomeIcon
         icon={faChevronDown}
         className={classNames("transition-transform duration-300 ease-in-out", { "rotate-180": !isVisible })}
      />
   </button>
);
