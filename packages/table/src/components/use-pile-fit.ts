import { useLayoutEffect, type RefObject } from "react";

/** Piles shrink no further than a comfortable touch target. */
const SMALLEST_PILE = 44;
const LARGEST_PILE = 160;

/**
 * Sizes the shared piles so every row fits the table's middle without
 * scrolling. Piles keep this size as cards and turns change; only the window
 * or the table's own layout (`layoutKey`) resizes them.
 */
export function usePileFit(
  shared: RefObject<HTMLElement | null>,
  layoutKey: string,
) {
  useLayoutEffect(() => {
    const section = shared.current;
    const middle = section?.parentElement;
    if (!section || !middle) return;
    const isRow = (band: Element) =>
      band.querySelector(':scope > [data-display="row"]') !== null;
    const bands = [...middle.querySelectorAll(".db-table-band")];
    const piles = [...section.querySelectorAll<HTMLElement>(".db-table-band")]
      // Rows beside piles in one band already grow and shrink to fit.
      .filter((band) => !isRow(band));
    if (piles.length === 0) return;
    const height = (elements: readonly Element[]) =>
      elements.reduce(
        (sum, element) => sum + element.getBoundingClientRect().height,
        0,
      );
    function fit() {
      const style = getComputedStyle(middle!);
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const inner =
        middle!.clientHeight -
        Number.parseFloat(style.paddingTop) -
        Number.parseFloat(style.paddingBottom);
      // The viewer's own rows and any shared rows keep a good share. Opponents
      // need only a strip: on their turn they borrow from the viewer's rows.
      const rows = bands.filter(
        (band) => isRow(band) && !band.closest(".db-table-opponent-area"),
      ).length;
      const opponent = middle!.querySelector(".db-table-opponent-area") ? 1 : 0;
      const bars = [
        ...middle!.querySelectorAll(
          ":scope > .db-table-section-tabs, :scope > .db-table-tray-bar",
        ),
      ];
      const gaps =
        Number.parseFloat(style.rowGap) *
        (piles.length + rows + opponent + bars.length - 1);
      const room =
        inner -
        gaps -
        height(bars) -
        opponent * 2.25 * rem -
        rows * Math.max(6.5 * rem, inner * 0.28);
      let low = SMALLEST_PILE;
      let high = LARGEST_PILE;
      while (high - low > 1) {
        const width = (low + high) / 2;
        section!.style.setProperty("--pile-fit", `${width}px`);
        if (height(piles) <= room) low = width;
        else high = width;
      }
      section!.style.setProperty("--pile-fit", `${Math.floor(low)}px`);
    }
    const observer = new ResizeObserver(fit);
    observer.observe(middle);
    fit();
    return () => observer.disconnect();
  }, [shared, layoutKey]);
}
