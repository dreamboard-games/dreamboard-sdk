import { useEffect, useState, type CSSProperties } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ShortcutBinding } from "@dreamboard-games/sdk";
import {
  compileManifest,
  createGame,
  defineTopologyManifest,
  z,
} from "@dreamboard-games/sdk/reducer";
import { localSource, type LocalSource } from "@dreamboard-games/sdk/testing";
import {
  createTable,
  Die,
  ImageCard,
  type ZoneLayout,
} from "@dreamboard-games/table";
import {
  applyFreePlaySetup,
  describeFreePlayMove,
  FreePlayCardFace,
  FreePlayDealButton,
  FreePlayPlayerTray,
  FreePlaySeat,
  FreePlaySelectionBar,
  FreePlayTableTray,
  freePlayComponentTools,
  freePlaySlotId,
  freePlayStateSchema,
  freePlayTools,
  freePlayView,
  freePlayZoneProps,
  initialFreePlayState,
} from "@dreamboard-games/table/free-play";
import "@dreamboard-games/table/free-play.css";

function svgCardDataUrl(opts: {
  readonly title: string;
  readonly subtitle: string;
  readonly bg: string;
  readonly border: string;
  readonly boxes: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly label: string;
    readonly rotation?: number;
  }>;
}) {
  const boxesSvg = opts.boxes
    .map((b) => {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const inner =
        `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="#ffffff" stroke="#1e293b" stroke-width="2.5"/>` +
        `<text x="${cx}" y="${cy + 5}" font-size="13" font-weight="600" text-anchor="middle" fill="#334155" font-family="system-ui, sans-serif">${b.label}</text>`;
      return b.rotation
        ? `<g transform="rotate(${b.rotation} ${cx} ${cy})">${inner}</g>`
        : inner;
    })
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350">` +
    `<rect width="250" height="350" rx="16" fill="${opts.bg}"/>` +
    `<rect x="10" y="10" width="230" height="330" rx="12" fill="none" stroke="${opts.border}" stroke-width="2" stroke-dasharray="6 4"/>` +
    `<text x="125" y="46" font-size="20" font-weight="700" text-anchor="middle" fill="#1e293b" font-family="system-ui, sans-serif">${opts.title}</text>` +
    `<text x="125" y="72" font-size="12" text-anchor="middle" fill="#475569" font-family="system-ui, sans-serif">${opts.subtitle}</text>` +
    boxesSvg +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const goblinsArt = svgCardDataUrl({
  title: "Attack of Goblins",
  subtitle: "Place dice of 5+ in all 3 slots",
  bg: "#ece6dc",
  border: "#94a3b8",
  boxes: [
    { x: 25, y: 238, w: 58, h: 66, label: "Dice 5" },
    { x: 96, y: 238, w: 58, h: 66, label: "Dice 5" },
    { x: 167, y: 238, w: 58, h: 66, label: "Dice 5" },
  ],
});

const shieldWallArt = svgCardDataUrl({
  title: "Shield Wall",
  subtitle: "45° Die slot · Token stack",
  bg: "#e2edf5",
  border: "#64748b",
  boxes: [
    { x: 41, y: 231, w: 66, h: 66, label: "Guard", rotation: 45 },
    { x: 141, y: 226, w: 76, h: 76, label: "Tokens" },
  ],
});

const dragonArt = svgCardDataUrl({
  title: "Ember Wyrm",
  subtitle: "Dice slots + Wound stack",
  bg: "#f6e5df",
  border: "#b45309",
  boxes: [
    { x: 25, y: 150, w: 90, h: 68, label: "Wounds" },
    { x: 135, y: 150, w: 90, h: 68, label: "Armor" },
    { x: 75, y: 242, w: 100, h: 68, label: "Strike" },
  ],
});

const CARD_ART_BY_NAME: Record<string, string> = {
  "Attack of Goblins": goblinsArt,
  "Goblin Scout": goblinsArt,
  "Shield Wall": shieldWallArt,
  "Ember Wyrm": dragonArt,
};

const manifest = compileManifest(
  defineTopologyManifest({
    players: { minPlayers: 2, maxPlayers: 2 },
    zones: [
      {
        id: "deck",
        name: "Encounter Deck",
        scope: "shared",
        visibility: "hidden",
      },
      {
        id: "table",
        name: "Active Encounters",
        scope: "shared",
        visibility: "public",
      },
      {
        id: "discard",
        name: "Defeated",
        scope: "shared",
        visibility: "public",
      },
      { id: "hand", name: "Hand", scope: "perPlayer", visibility: "ownerOnly" },
      {
        id: "shared_tray",
        name: "Shared Tray",
        scope: "shared",
        visibility: "public",
      },
      {
        id: "player_tray",
        name: "Hero Tray",
        scope: "perPlayer",
        visibility: "public",
      },
      {
        id: "encounters_slots",
        name: "Card Slots",
        attachedTo: { cardSet: "encounters" },
        visibility: "public",
      },
    ],
    cardSets: [
      {
        id: "encounters",
        name: "Encounters",
        defaultHome: { type: "zone", zoneId: "table" },
        cards: [
          {
            id: "attack_of_goblins",
            name: "Attack of Goblins",
            cardType: "encounter",
            count: 1,
            home: { type: "zone", zoneId: "table" },
            slots: [
              {
                id: "dice_5_1",
                name: "Dice 5",
                face: "front",
                rect: { x: 0.1, y: 0.68, width: 0.232, height: 0.189 },
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "dice_5_2",
                name: "Dice 5",
                face: "front",
                rect: { x: 0.384, y: 0.68, width: 0.232, height: 0.189 },
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "dice_5_3",
                name: "Dice 5",
                face: "front",
                rect: { x: 0.668, y: 0.68, width: 0.232, height: 0.189 },
                accepts: ["die"],
                capacity: 1,
              },
            ],
            properties: {},
          },
          {
            id: "shield_wall",
            name: "Shield Wall",
            cardType: "encounter",
            count: 1,
            home: { type: "zone", zoneId: "table" },
            slots: [
              {
                id: "guard",
                name: "Guard",
                face: "front",
                rect: { x: 0.164, y: 0.66, width: 0.264, height: 0.1886 },
                rotation: 45,
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "tokens",
                name: "Tokens",
                face: "front",
                rect: { x: 0.564, y: 0.6457, width: 0.304, height: 0.2171 },
                accepts: ["piece"],
              },
            ],
            properties: {},
          },
          {
            id: "ember_wyrm",
            name: "Ember Wyrm",
            cardType: "encounter",
            count: 1,
            home: { type: "zone", zoneId: "table" },
            slots: [
              {
                id: "wounds",
                name: "Wounds",
                face: "front",
                rect: { x: 0.1, y: 0.428, width: 0.36, height: 0.194 },
                accepts: ["piece"],
              },
              {
                id: "armor",
                name: "Armor",
                face: "front",
                rect: { x: 0.54, y: 0.428, width: 0.36, height: 0.194 },
                accepts: ["die", "piece"],
                capacity: 1,
              },
              {
                id: "strike",
                name: "Strike",
                face: "front",
                rect: { x: 0.3, y: 0.691, width: 0.4, height: 0.194 },
                accepts: ["die"],
                capacity: 1,
              },
            ],
            properties: {},
          },
          {
            id: "reserve_goblin",
            name: "Goblin Scout",
            cardType: "encounter",
            count: 4,
            home: { type: "zone", zoneId: "deck" },
            slots: [
              {
                id: "dice_5_1",
                name: "Dice 5",
                face: "front",
                rect: { x: 0.1, y: 0.68, width: 0.232, height: 0.189 },
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "dice_5_2",
                name: "Dice 5",
                face: "front",
                rect: { x: 0.384, y: 0.68, width: 0.232, height: 0.189 },
                accepts: ["die"],
                capacity: 1,
              },
              {
                id: "dice_5_3",
                name: "Dice 5",
                face: "front",
                rect: { x: 0.668, y: 0.68, width: 0.232, height: 0.189 },
                accepts: ["die"],
                capacity: 1,
              },
            ],
            properties: {},
          },
        ],
        cardSchema: z.object({}),
      },
    ],
    dieTypes: [
      {
        id: "hero_d6",
        name: "Hero d6",
        sides: 6,
        fieldsSchema: z.object({ color: z.string().optional() }),
      },
      {
        id: "action_d6",
        name: "Action d6",
        sides: 6,
        fieldsSchema: z.object({ color: z.string().optional() }),
      },
      {
        id: "damage_d8",
        name: "Damage d8",
        sides: 8,
        fieldsSchema: z.object({ color: z.string().optional() }),
      },
      {
        id: "fate_d20",
        name: "Fate d20",
        sides: 20,
        fieldsSchema: z.object({ color: z.string().optional() }),
      },
    ],
    dieSeeds: [
      {
        id: "hero_d6",
        typeId: "hero_d6",
        count: 3,
        scope: "perPlayer",
        home: { type: "zone", zoneId: "player_tray" },
        fields: { color: "#f5f0e6" },
      },
      {
        id: "action_d6",
        typeId: "action_d6",
        count: 1,
        scope: "shared",
        home: { type: "zone", zoneId: "shared_tray" },
        fields: { color: "#d97706" },
      },
      {
        id: "damage_d8",
        typeId: "damage_d8",
        count: 1,
        scope: "shared",
        home: { type: "zone", zoneId: "shared_tray" },
        fields: { color: "#dc2626" },
      },
      {
        id: "fate_d20",
        typeId: "fate_d20",
        count: 1,
        scope: "shared",
        home: { type: "zone", zoneId: "shared_tray" },
        fields: { color: "#2563eb" },
      },
    ],
    pieceTypes: [
      {
        id: "wound",
        name: "Wound",
        fieldsSchema: z.object({
          icon: z.string().optional(),
          color: z.string().optional(),
        }),
      },
      {
        id: "gold",
        name: "Gold",
        fieldsSchema: z.object({
          icon: z.string().optional(),
          color: z.string().optional(),
        }),
      },
      {
        id: "shield",
        name: "Shield",
        fieldsSchema: z.object({
          icon: z.string().optional(),
          color: z.string().optional(),
        }),
      },
    ],
    pieceSeeds: [
      {
        id: "wound",
        typeId: "wound",
        count: 4,
        scope: "shared",
        home: { type: "zone", zoneId: "shared_tray" },
        fields: { icon: "●", color: "#dc2626" },
      },
      {
        id: "gold",
        typeId: "gold",
        count: 3,
        scope: "shared",
        home: { type: "zone", zoneId: "shared_tray" },
        fields: { icon: "★", color: "#d97706" },
      },
      {
        id: "shield",
        typeId: "shield",
        count: 2,
        scope: "perPlayer",
        home: { type: "zone", zoneId: "player_tray" },
        fields: { icon: "⛨", color: "#16a34a" },
      },
    ],
    resources: [{ id: "hp", name: "HP", icon: "♥", visibility: "public" }],
  }),
);

const model = createGame({
  manifest,
  phases: { play: z.object({}) },
  state: {
    public: z.object({}),
    private: z.object({}),
    hidden: freePlayStateSchema(manifest),
  },
});

const play = model.phase("play");
const tools = freePlayTools(play);
const cardZones = ["deck", "table", "discard", "hand"] as const;
const orderedZones = ["table", "hand"] as const;
const piles = ["deck", "discard"] as const;

const definition = model.assemble({
  initial: { hidden: initialFreePlayState },
  phases: {
    play: play.define({
      kind: "player",
      enter(ctx) {
        applyFreePlaySetup(ctx.tx, { counters: { hp: 10 } });
        ctx.tx.setActivePlayers(ctx.q.player.order());
      },
      interactions: {
        draw: tools.draw({ zones: cardZones }),
        deal: tools.deal({ from: ["deck"], to: "hand" }),
        move: tools.move({ zones: cardZones, piles }),
        reorder: tools.reorder({ zones: orderedZones }),
        place: tools.place({ from: cardZones, to: orderedZones }),
        shuffle: tools.shuffle({ zones: cardZones }),
        flip: tools.flip({ zones: cardZones }),
        rotateLeft: tools.rotateLeft({ zones: cardZones }),
        rotateRight: tools.rotateRight({ zones: cardZones }),
        sendToBack: tools.sendToBack({ zones: cardZones }),
        increaseCounter: tools.increaseCounter({ counters: ["hp"] }),
        decreaseCounter: tools.decreaseCounter({ counters: ["hp"] }),
        ...freePlayComponentTools(play),
      },
    }),
  },
  view: model.view(freePlayView),
});

const table = createTable<typeof definition>();
const layout = {
  deck: { display: "pile", size: "compact" },
  table: { display: "row", size: "wide", prominence: "primary" },
  discard: { display: "pile", size: "compact" },
  hand: { display: "hand", size: "wide" },
  shared_tray: { display: "tray" },
  player_tray: { display: "tray" },
} satisfies Record<string, ZoneLayout>;

function FreePlayDiceBoard() {
  const game = table.useGame();
  const selected = game.cardSelection.cardIds;
  const cardIdsFor = <T extends (typeof selected)[number]>(id: T) =>
    selected.includes(id) ? [...selected] : [id];
  const bindings: ShortcutBinding<typeof definition>[] = [
    {
      keys: ["1"],
      label: "Draw 1 card",
      target: "zone",
      zoneId: "deck",
      kind: "interaction",
      interaction: "play.draw",
      inputs: ({ target }) => ({
        source: freePlaySlotId(target.zoneId, target.hostId),
        destination: freePlaySlotId("hand", game.me!.id),
      }),
    },
    {
      keys: ["r"],
      label: "Shuffle",
      target: "zone",
      zoneId: "deck",
      kind: "interaction",
      interaction: "play.shuffle",
      inputs: ({ target }) => ({
        slot: freePlaySlotId(target.zoneId, target.hostId),
      }),
    },
    {
      keys: ["f"],
      label: "Flip card",
      target: "card",
      input: "cardIds",
      kind: "interaction",
      interaction: "play.flip",
      inputs: ({ target }) => ({ cardIds: cardIdsFor(target.value) }),
    },
    {
      keys: ["q"],
      label: "Rotate left",
      target: "card",
      input: "cardIds",
      kind: "interaction",
      interaction: "play.rotateLeft",
      inputs: ({ target }) => ({ cardIds: cardIdsFor(target.value) }),
    },
    {
      keys: ["e"],
      label: "Rotate right",
      target: "card",
      input: "cardIds",
      kind: "interaction",
      interaction: "play.rotateRight",
      inputs: ({ target }) => ({ cardIds: cardIdsFor(target.value) }),
    },
    {
      keys: ["b"],
      label: "Send to back",
      target: "card",
      input: "cardIds",
      kind: "interaction",
      interaction: "play.sendToBack",
      inputs: ({ target }) => ({ cardIds: cardIdsFor(target.value) }),
    },
  ];
  return (
    <table.GameTable
      className="db-free-play"
      bindings={bindings}
      layout={layout}
      status={describeFreePlayMove(game.view, game.players.getAll())}
      tray={<FreePlayTableTray view={game.view} />}
      playerTray={<FreePlayPlayerTray view={game.view} />}
      renderPlayer={(player) => (
        <FreePlaySeat player={player} view={game.view} layout={layout} />
      )}
      footer={<FreePlaySelectionBar />}
      renderZone={(zone, hostId) => (
        <table.TableZone
          zone={zone}
          hostId={hostId}
          {...freePlayZoneProps(zone, hostId, {
            move: "play.move",
            shuffle: "play.shuffle",
            reorder: "play.reorder",
            insert: "play.place",
          })}
          renderCard={(card, state, cardLayout) => {
            const art = card.view?.name
              ? CARD_ART_BY_NAME[card.view.name]
              : undefined;
            return (
              <FreePlayCardFace
                card={card}
                state={state}
                layout={cardLayout}
                view={game.view}
              >
                {card.view && art ? (
                  <ImageCard
                    src={art}
                    alt={card.view.name ?? "Card"}
                    state={state}
                  />
                ) : undefined}
              </FreePlayCardFace>
            );
          }}
          draw={
            zone.id === "deck" && game.me
              ? {
                  interaction: "play.draw",
                  destinationZoneId: "hand",
                  destinationHostId: game.me.id,
                  params: {
                    source: freePlaySlotId(zone.id, hostId),
                    destination: freePlaySlotId("hand", game.me.id),
                  },
                  menu: (
                    <FreePlayDealButton interaction="play.deal" source="deck" />
                  ),
                }
              : undefined
          }
        />
      )}
    />
  );
}

function FreePlayDiceTableStory() {
  const [source, setSource] = useState<LocalSource<typeof definition>>();
  useEffect(() => {
    let cancelled = false;
    let created: LocalSource<typeof definition> | undefined;
    void localSource(definition, { players: 2, seed: 7 }).then((value) => {
      if (cancelled) value.dispose();
      else {
        created = value;
        setSource(value);
      }
    });
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, []);
  if (!source) return <p style={{ padding: 24 }}>Loading Free Play table…</p>;
  return (
    <table.GameProvider source={source}>
      <FreePlayDiceBoard />
    </table.GameProvider>
  );
}

const DIE_SHOWCASE = [
  { sides: 4, label: "d4 · Tetrahedron", color: "#16a34a" },
  { sides: 6, label: "d6 · Cube (pips)", color: "#0f766e" },
  { sides: 8, label: "d8 · Octahedron", color: "#dc2626" },
  { sides: 10, label: "d10 · Pentagonal", color: "#d97706" },
  { sides: 12, label: "d12 · Dodecahedron", color: "#7c3aed" },
  { sides: 20, label: "d20 · Icosahedron", color: "#2563eb" },
] as const;

function PolyhedralDiceShowcase() {
  const [values, setValues] = useState<Record<number, number>>({
    4: 4,
    6: 5,
    8: 7,
    10: 9,
    12: 11,
    20: 20,
  });
  const [rolls, setRolls] = useState<Record<number, number>>({
    4: 0,
    6: 0,
    8: 0,
    10: 0,
    12: 0,
    20: 0,
  });

  function rollOne(sides: number) {
    setValues((prev) => ({
      ...prev,
      [sides]: Math.floor(Math.random() * sides) + 1,
    }));
    setRolls((prev) => ({ ...prev, [sides]: (prev[sides] ?? 0) + 1 }));
  }

  function stepValue(sides: number, delta: number) {
    setValues((prev) => ({
      ...prev,
      [sides]: Math.max(1, Math.min(sides, (prev[sides] ?? 1) + delta)),
    }));
  }

  function rollAll() {
    for (const item of DIE_SHOWCASE) rollOne(item.sides);
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        padding: 32,
        background: "#1c2833",
        color: "#f8fafc",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 960,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: 24,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 22 }}>
              Polyhedral Dice Showcase (d4 – d20)
            </h2>
            <p style={{ margin: "6px 0 0", color: "#94a3b8", fontSize: 14 }}>
              Click any die to roll with tumble animation, or use − / + to step
              through every face value.
            </p>
          </div>
          <button
            type="button"
            onClick={rollAll}
            style={{
              padding: "8px 16px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(255,255,255,0.12)",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Roll all dice
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 16,
          }}
        >
          {DIE_SHOWCASE.map(({ sides, label, color }) => (
            <div
              key={sides}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 16,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14 }}>{label}</div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                }}
              >
                <Die
                  sides={sides}
                  value={values[sides] ?? null}
                  rollKey={rolls[sides] ?? 0}
                  size="sm"
                  label={`Roll small ${label}`}
                  onRoll={() => rollOne(sides)}
                />
                <Die
                  sides={sides}
                  value={values[sides] ?? null}
                  rollKey={rolls[sides] ?? 0}
                  size="md"
                  label={`Roll medium ${label}`}
                  style={
                    {
                      "--db-die-bg": color,
                      "--db-die-stroke": `color-mix(in srgb, ${color} 70%, #000)`,
                      "--db-die-ink": "#ffffff",
                      "--db-die-accent": color,
                    } as CSSProperties
                  }
                  onRoll={() => rollOne(sides)}
                />
                <Die
                  sides={sides}
                  value={values[sides] ?? null}
                  rollKey={rolls[sides] ?? 0}
                  size="lg"
                  variant="tactile"
                  label={`Roll large ${label}`}
                  onRoll={() => rollOne(sides)}
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => stepValue(sides, -1)}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    border: "1px solid rgba(255,255,255,0.2)",
                    background: "rgba(255,255,255,0.08)",
                    color: "#fff",
                    cursor: "pointer",
                  }}
                >
                  −
                </button>
                <span
                  style={{
                    minWidth: 42,
                    textAlign: "center",
                    fontVariantNumeric: "tabular-nums",
                    fontSize: 14,
                  }}
                >
                  {values[sides]} / {sides}
                </span>
                <button
                  type="button"
                  onClick={() => stepValue(sides, 1)}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    border: "1px solid rgba(255,255,255,0.2)",
                    background: "rgba(255,255,255,0.08)",
                    color: "#fff",
                    cursor: "pointer",
                  }}
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Table/Free Play Dice & Card Slots",
  component: FreePlayDiceTableStory,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof FreePlayDiceTableStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FreePlayTableWithTraysAndSlots: Story = {};

export const PolyhedralDiceTypes: Story = {
  render: () => <PolyhedralDiceShowcase />,
};
