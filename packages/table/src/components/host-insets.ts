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
