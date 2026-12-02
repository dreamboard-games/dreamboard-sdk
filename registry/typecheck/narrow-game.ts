import {
  boardFeature,
  dragFeature,
  handFeature,
  originsFeature,
  panZoomFeature,
  shortcutsFeature,
} from "@dreamboard-games/sdk";
import type {
  Card,
  CoreInstance,
  FeatureContext,
  GameSnapshot,
  IdOf,
  InteractionKey as SDKInteractionKey,
  Player,
  SeatCardId,
  ShortcutTarget as SDKShortcutTarget,
  ShortcutZoneTarget as SDKShortcutZoneTarget,
  ViewOf,
} from "@dreamboard-games/sdk";
import type { CardGestureOptions } from "@dreamboard-games/sdk/react";
import { createGameHook } from "@dreamboard-games/sdk/react";
import {
  compileManifest,
  createGame,
  type GameTopologyManifest,
} from "@dreamboard-games/sdk/reducer";
import { z } from "zod";

/**
 * Narrow rule-enforced game binding: single-card `inputs.card`, a `form.choice`
 * phase, and discriminated shared + per-player zones, with no `position` or
 * `"many"` card inputs. Proves card registry items compile under strict narrowing.
 */
const manifest = {
  players: { minPlayers: 2, maxPlayers: 4 },
  cardSets: [
    {
      id: "cards",
      name: "Cards",
      defaultHome: { type: "zone", zoneId: "deck" },
      cardSchema: {
        type: "object",
        properties: {
          suit: { type: "string" },
          rank: { type: "number" },
        },
        required: ["suit", "rank"],
      },
      cards: [
        {
          id: "hearts-ace",
          cardType: "cards",
          name: "Ace of Hearts",
          count: 1,
          properties: { suit: "hearts", rank: 14 },
        },
      ],
    },
  ],
  zones: [
    { id: "deck", name: "Deck", scope: "shared", visibility: "hidden" },
    { id: "trick", name: "Trick", scope: "shared", visibility: "public" },
    { id: "hand", name: "Hand", scope: "perPlayer", visibility: "ownerOnly" },
  ],
} as const satisfies GameTopologyManifest;

const contract = compileManifest(manifest);

const game = createGame({
  manifest: contract,
  state: {
    public: z.object({
      trump: z.string().nullable(),
    }),
    private: z.object({}),
    hidden: z.object({}),
  },
  phases: {
    bidding: z.object({}),
    playing: z.object({}),
  },
});

const bidding = game.phase("bidding");
const playing = game.phase("playing");

const trumpSuit = bidding.inputs.form.choice({
  choices: [
    { value: "hearts", label: "Hearts" },
    { value: "spades", label: "Spades" },
  ],
  defaultValue: "hearts",
});

const cardId = playing.inputs.card({
  from: ["hand"],
});

export const assembled = game.assemble({
  initial: {
    public: () => ({ trump: null }),
    private: () => ({}),
    hidden: () => ({}),
  },
  initialPhase: "bidding",
  phases: {
    bidding: bidding.define({
      kind: "player",
      initialState: () => ({}),
      interactions: {
        chooseTrump: bidding.interaction({
          presentation: { label: "Choose trump" },
          inputs: { suit: trumpSuit },
          reduce({ tx, input }) {
            tx.patchPublicState({ trump: input.params.suit });
            tx.transition("playing");
          },
        }),
      },
    }),
    playing: playing.define({
      kind: "player",
      initialState: () => ({}),
      interactions: {
        playCard: playing.interaction({
          presentation: { label: "Play card" },
          inputs: { cardId },
          reduce({ tx, input }) {
            tx.moveComponentToZone({
              componentId: input.params.cardId,
              to: { zoneId: "trick", hostId: "table" },
              playedBy: input.playerId,
            });
          },
        }),
      },
    }),
  },
  view: game.view(({ state }) => ({
    trump: state.publicState.trump,
  })),
});

type Definition = typeof assembled;

function features(
  core: CoreInstance<Definition>,
  context: FeatureContext<Definition>,
) {
  return {
    board: boardFeature(core, context),
    drag: dragFeature(core, context),
    hand: handFeature(core, context, {
      zones: {
        hand: {
          defaultSort: "dealt",
          sorts: {
            dealt: { compare: (left, right) => left.index - right.index },
          },
        },
      },
    }),
    origins: originsFeature(core),
    shortcuts: shortcutsFeature(core, context),
    panZoom: panZoomFeature(core, context),
  };
}

type EnabledFeatures = ReturnType<typeof features>;
export type GameModel = GameSnapshot<Definition, EnabledFeatures>;
export type GameCard = Card<Definition, EnabledFeatures>;
export type CardId = SeatCardId<Definition>;
export type ZoneId = IdOf<Definition, "zoneId">;
export type GamePlayer = Player<Definition>;
export type GameView = ViewOf<Definition>;
export type InteractionKey = SDKInteractionKey<Definition>;
export type ShortcutTarget = SDKShortcutTarget<Definition>;
export type ShortcutZoneTarget = SDKShortcutZoneTarget<Definition>;
export type CardDrag = CardGestureOptions<Definition>["drag"];

export const {
  useGame,
  GameProvider: SDKGameProvider,
  useCardGesture,
  useCardRow,
  useActiveCard,
  useGameShortcuts,
  useShortcutTarget,
  useShortcutHints,
  useDropArea,
  useDragOverlay,
  useZonePresentation,
  useCardPresentation,
} = createGameHook<Definition>()({
  features,
  debug: false,
});

export { GameProvider } from "../items/game-provider";
