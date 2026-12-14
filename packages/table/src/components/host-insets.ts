import { useLayoutEffect } from "react";

let activeCornerRequesters = 0;

/**
 * Request the host's two 44px top corners while an owning top chrome bar
 * (docked TableStage header, TutorialOverlay, or RuleSheet) is mounted.
 * Multiple active owners share a reference count so unmounting one never
 * drops another's claim. Explicit game-authored `--db-host-controls`
 * policies always take precedence.
 */
export function useHostCorners(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (
      activeCornerRequesters === 0 &&
      getComputedStyle(root).getPropertyValue("--db-host-controls").trim()
    ) {
      return;
    }
    if (activeCornerRequesters === 0) {
      root.setAttribute("data-db-stage-corners", "");
    }
    activeCornerRequesters += 1;
    return () => {
      activeCornerRequesters = Math.max(0, activeCornerRequesters - 1);
      if (activeCornerRequesters === 0) {
        root.removeAttribute("data-db-stage-corners");
      }
    };
  }, [active]);
}

/**
 * A host that floats its own chrome over the game's top edge (Studio's
 * playtest toolbar) names that band's height in px as --db-host-inset-top on
 * the game document. Popovers keep clear of it so they stay clickable.
 */
export function hostCollisionPadding() {
  const top =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--db-host-inset-top",
      ),
    ) || 0;
  return { top: top + 8, right: 8, bottom: 8, left: 8 };
}
