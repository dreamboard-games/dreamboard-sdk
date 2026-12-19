import { createLucideIcon } from "lucide-react";

// Redrawn on Lucide's 24-unit grid for the 17px toolbar. See README for credits.
export const CardDraw = createLucideIcon("CardDraw", [
  ["path", { d: "M12 10V2m-3.5 3.5L12 2l3.5 3.5", key: "lift" }],
  ["path", { d: "m6 8-4 2 10 5 10-5-4-2", key: "card" }],
  ["path", { d: "m2 13.5 10 5 10-5M2 17l10 5 10-5", key: "pile" }],
]);

export const CardDeal = createLucideIcon("CardDeal", [
  [
    "rect",
    {
      x: 2.75,
      y: 3.75,
      width: 9,
      height: 13,
      rx: 1.5,
      transform: "rotate(-18 7 10)",
      key: "face",
    },
  ],
  [
    "path",
    {
      d: "M7.25 7.45c-1 1.1-2.3 2-2.3 3.1a1.4 1.4 0 0 0 2 .9L6.7 13h1.6l-.5-1.4a1.4 1.4 0 0 0 2-.9c0-1.1-1.3-2-2.3-3.1Z",
      transform: "rotate(-18 7 10)",
      fill: "currentColor",
      stroke: "none",
      key: "spade",
    },
  ],
  [
    "path",
    {
      d: "m13 3.5 2.5.3q1.7.2 1.4 2l-1.7 11.5q-.2 1.6-1.9 1.3L10 18",
      key: "middle",
    },
  ],
  [
    "path",
    {
      d: "m20 7.5 1.5 1q1.4.9.5 2.4l-6.2 10q-.9 1.4-2.3.6L12 20.6",
      key: "back",
    },
  ],
]);

export const CardShuffle = createLucideIcon("CardShuffle", [
  [
    "path",
    {
      d: "M14 5a2 2 0 0 0-2.5-1.5l-8 2.2a2 2 0 0 0-1.4 2.4l3 11a2 2 0 0 0 2.4 1.4l7.5-2",
      key: "cards",
    },
  ],
  [
    "path",
    { d: "M8.5 8H10c4 0 5 8 9 8h3m-2.5-2.5L22 16l-2.5 2.5", key: "down" },
  ],
  [
    "path",
    {
      d: "M8.5 16H10q1.5 0 2.5-1.5M16.5 9.5Q17.5 8 19 8h3m-2.5-2.5L22 8l-2.5 2.5",
      key: "up",
    },
  ],
]);

export const CardFlip = createLucideIcon("CardFlip", [
  [
    "path",
    {
      d: "M17 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1",
      transform: "rotate(-15 10 12)",
      key: "card",
    },
  ],
  ["path", { d: "M15.5 5c9 0 9 9-5 9m3-3.5-3 3.5 4 2.5", key: "turn" }],
]);

// The card outline distinguishes playing a card from starting media.
export const CardPlay = createLucideIcon("CardPlay", [
  ["rect", { x: 2, y: 7, width: 10, height: 14, rx: 2, key: "card" }],
  ["path", { d: "m15 9 6-6m-6 0h6v6", key: "out" }],
]);

export const CardDiscard = createLucideIcon("CardDiscard", [
  ["rect", { x: 8, y: 2, width: 8, height: 10, rx: 1.5, key: "card" }],
  ["path", { d: "M5 12H3L2 21h20l-1-9h-2", key: "tray" }],
  ["path", { d: "M12 12v6m-3-3 3 3 3-3", key: "down" }],
]);
