# Teach a game from the lobby

Keep illustrated rules in `ui/rules.tsx`. Render a `RuleSheet` with a title and one `RuleSection` per idea. Use `RuleCardGallery` for card faces from the game's own assets, `RuleExample` for a captioned legal or illegal move, and `RuleCallout` for scoring. The host can open the rules before a game has started.

## Designing an Inside-Out interactive tutorial

Place a guided lesson in `ui/tutorial.json`. Never front-load setup, lore, scoring tables, or edge cases on step 1. Use an **Inside-Out (goal-first)** structure:

1. **Start with a hook on an almost-finished board**: drop the learner directly into a decisive late-round moment where one tactile play wins a trick, scores a combo, or triggers a signature card. Let them feel the payoff in the first 10 seconds.
2. **Layer one mechanic per chapter**: use independent `chapters` with their own deterministic `setup` so each concept (core loop, trump/exceptions, economy/market, powers/charms) starts on a clean, purpose-built board state without tedious filler turns.
3. **Alternate clean animated vignettes with live interactive prompts**:
   - Put explanations on a dedicated **vignette stage** (`vignette: "id"`) with short, punchy 1-line `prompts` (`cue` drives looping/keyframed animations built from real card art using `TutorialVignetteStage`, `TutorialVignetteCard`, and `TutorialScorePop`). Hide live-table clutter while explaining.
   - Show the **live table only when the learner acts** (`prompt` steps) or watches the immediate payoff (`scripted` steps), keeping the dialogue bar docked cleanly at the top.
   - Use `focusCard` on an `explain` step to pop a centered card zoom over the dimmed table right before the learner plays a signature card.
4. **Make the target choice unmistakable**:
   - `TutorialOverlay` automatically lifts and floats the exact `[data-card]` (or `[data-target]`) resolved from the prompt's `action` while softly dimming sibling cards in the same zone.
   - For non-card controls (buttons, keypads, confirm actions), place `data-spotlight="exact-choice"` on the specific target button rather than an entire container tray.

## Authoring `ui/tutorial.json`

Each lesson declares `title`, optional `estimatedSeconds`, and one or more `chapters`. The first chapter must declare a `setup` (`players`, `learnerSeat`, `seed`, optional `options`, and `actions` fast-forwarded silently through the real reducer). Later chapters may either supply a new `setup` to jump straight to a curated scenario or omit `setup` to continue from the previous chapter's state.

```json
{
  "title": "Learn the game",
  "estimatedSeconds": 90,
  "chapters": [
    {
      "id": "hook",
      "title": "Win the final trick",
      "setup": {
        "players": 4,
        "learnerSeat": 2,
        "seed": 17,
        "actions": []
      },
      "steps": [
        {
          "kind": "explain",
          "focusCard": "blade",
          "prompts": [
            { "text": "One trick left to hit your bid!" },
            {
              "text": "Blade counts as trump any time — play it to steal this trick."
            }
          ]
        },
        {
          "kind": "prompt",
          "message": "Play Blade to win the trick and score the +10 bid bonus.",
          "action": {
            "seat": 2,
            "interactionId": "play",
            "params": {},
            "targetIndices": { "cardId": 0 }
          },
          "wrongHint": "Play Blade so you take the final trick.",
          "onWrong": "rewind"
        }
      ]
    },
    {
      "id": "trick-loop",
      "title": "Follow suit & trump",
      "setup": { "players": 4, "learnerSeat": 2, "seed": 23, "actions": [] },
      "steps": [
        {
          "kind": "explain",
          "vignette": "follow-and-trump",
          "prompts": [
            {
              "text": "The first card sets the suit everyone must follow.",
              "cue": "follow"
            },
            {
              "text": "Out of that suit? Cut with trump to beat even a 14.",
              "cue": "trump"
            }
          ]
        }
      ]
    }
  ]
}
```

### Start a chapter from a saved position

When a chapter needs a mid-game board, register that position with `defineDevScenarios` and name it in `setup.scenario`. This replaces a long `actions` list whose only job is to reach the position.

```ts
// game/dev-scenarios.ts
import { defineDevScenarios } from "@dreamboard-games/sdk/reducer";
import game from "./game";

export const devScenarios = defineDevScenarios(game, [
  {
    id: "last-round",
    title: "Last round, one trick from winning",
    players: 4,
    seed: 17,
    patchState: { publicState: { round: 10 } },
  },
]);
```

```json
"setup": { "players": 4, "learnerSeat": 2, "scenario": "last-round" }
```

The scenario owns the seed, options, state patch and queued rolls, so a setup with `scenario` cannot also declare `seed` or `options`. Later rolls and shuffles follow the scenario's seed, not the game the position came from. If the lesson depends on a result, set it with the scenario's `rngQueue`. `players` must match the scenario. Optional `actions` run after the position opens. `learnerSeat` decides the seat, not the scenario's `seat`.

Pass the same registration to `createReducerBundle(game, { devScenarios })` and to `verifyTutorial(game, lesson, { devScenarios })`. The host must also support scenario setups: it opens the chapter with the bundle's `setupDevScenario`. Studio does not support them yet, so keep using `seed` and `actions` in lessons you publish there until it does.

### Prompt inputs & wrong-move handling

- Prefer `targetIndices` over brittle card instance IDs whenever target order is stable in the acting seat's projection. Literal `params` remain supported for fixed choices or known IDs.
- On a `prompt`, `onWrong` defaults to `"block"` (shows `wrongHint` immediately without mutating state). Use `"rewind"` to let a legal-but-off-script move play out briefly before the host restores the checkpoint and displays `wrongHint`.

## Wiring `TutorialOverlay` and vignettes in the UI

Pass `ui/tutorial.json` through `defineTutorial` from `@dreamboard-games/sdk`. Wire `onNext`, `onPrev`, `onReplay`, and `onExit` from `iframeSource`, and pass a `vignettes` map for animated explanation stages plus `renderCardFocus` for zoomed card callouts.

`TutorialOverlay` includes controllable typewriter playback (tap to finish the current line, tap again to advance; `typewriter={false}` or `{ charsPerSecond }` to customize; instant under `prefers-reduced-motion`), a fixed 2-line coach body that avoids vertical layout jumps, a dimmed cinematic chapter intro banner when entering vignette chapters (`chapterBanner` with configurable `minDurationMs` dismiss guard and `maxDurationMs` auto-close, skipping chapter 0's hook by default), click and `Alt`+hover card enlargement on every `TutorialVignetteCard` with image art (`inspectable` defaults to `true`), optional live-table tap-anywhere progression (`liveExplainTapToContinue`), optional Skip visibility (`showSkip`), a Back button (`onPrev`) that steps back through prompts and restores host checkpoints across steps/chapters, keyboard navigation (`Space`/`Enter`/`ArrowRight` and `ArrowLeft`), and responsive mobile + desktop layouts.

### Pop-ups during a lesson

`explain` steps, vignettes and the completion card cover any game pop-up with a `z-index` of 61 or lower, so a results card can't block the lesson after a chapter plays to the end. During a `prompt` or `scripted` step the coach stays below the game's menus and dialogs, because the learner may need them to make the move. If a results card would hide the board while you explain it, don't render it in tutorial mode.

### Token-styled vignette primitives

Compose looping explanation vignettes from `@dreamboard-games/table`'s built-in primitives instead of writing custom CSS keyframes per game:

- `TutorialVignetteStage`: centered responsive frame with optional `label` and `badge`.
- `TutorialVignetteCard`: card art tile with `state` (`"default" | "glow" | "dim" | "winner" | "sideways"`), looping `motion` presets (`"play-in" | "play-win" | "play-lose" | "beaten" | "draft" | "flip" | "pulse"`), `size="large"` for focus callouts, floating `callout` pill, and automatic click/`Alt`+hover inspection.
- `TutorialVignetteMat` & `TutorialVignetteSlot`: dashed mini play area with target slots and `hint` labels.
- `TutorialVignetteFan`: natural left-to-right overlapping hand fan keeping every top-left card index readable (`role: "default" | "legal" | "locked" | "play"`).
- `TutorialVignetteFlow`: animated vertical phase/round loop (`steps` + optional `loopLabel`, collapsing cleanly on landscape phone).
- `TutorialVignetteRow`: horizontal card or comparison shelf with optional `stagger` highlight wave.
- `TutorialVignetteMeter`: sequential animated pip/threshold meter (`count`, optional `overCount`, `tone`, `label`).
- `TutorialVignetteOrder`: turn-order / priority pill strip with an `activeIndex` highlight.
- `TutorialScorePop` & `TutorialInlineIcon`: callout pills (`animate="beat"` syncs with looping card plays) and baseline-aligned inline resource icons.

All primitives inherit the game's theme tokens (`--background`, `--card`, `--card-foreground`, `--primary`, `--primary-foreground`, `--secondary`, `--border`, `--ring`) and honor optional overrides `--db-tutorial-accent`, `--db-tutorial-win`, `--db-tutorial-win-bg`, `--db-tutorial-warn`, `--db-tutorial-warn-bg`, `--db-tutorial-font-display`, `--db-vignette-card-w`, and `--db-vignette-loop-duration`. Every animation degrades cleanly under `prefers-reduced-motion: reduce`.

```tsx
import { useState } from "react";
import {
  defineTutorial,
  iframeSource,
  type PluginLaunchMode,
  type TutorialProgress,
} from "@dreamboard-games/sdk";
import {
  TutorialOverlay,
  TutorialVignetteCard,
  TutorialVignetteStage,
  type TutorialVignetteProps,
} from "@dreamboard-games/table";
import { GameProvider } from "./game";
import { Table } from "./table";
import Rules from "./rules";
import definition from "./tutorial.json";

const lesson = defineTutorial(definition);

function FollowAndTrumpVignette({ cue }: TutorialVignetteProps) {
  return (
    <TutorialVignetteStage
      label={
        cue === "trump" ? "Out of suit — Trump wins" : "Must follow led suit"
      }
    >
      {/* Render looping card motion with TutorialVignetteCard + TutorialScorePop */}
    </TutorialVignetteStage>
  );
}

export function App() {
  const [mode, setMode] = useState<PluginLaunchMode>("play");
  const [progress, setProgress] = useState<TutorialProgress>();
  const [source] = useState(() =>
    iframeSource({
      hasVisualRules: true,
      hasTutorial: true,
      onPresentationChange: ({ mode }) => setMode(mode),
      onTutorialProgress: setProgress,
    }),
  );
  return (
    <GameProvider source={source}>
      {mode === "rules" ? (
        <Rules resolveAsset={source.resolveAsset} onClose={source.exitMode} />
      ) : (
        <Table
          overlay={
            mode === "tutorial" &&
            progress && (
              <TutorialOverlay
                lesson={lesson}
                progress={progress}
                vignettes={{ "follow-and-trump": FollowAndTrumpVignette }}
                onNext={source.nextTutorialStep}
                onPrev={source.prevTutorialStep}
                onReplay={source.replayTutorial}
                onExit={source.exitMode}
              />
            )
          }
        />
      )}
    </GameProvider>
  );
}
```

In a reducer test, call `await verifyTutorial(game, lesson)` from `@dreamboard-games/sdk/testing`. It replays every chapter's setup, learner prompt, and scripted move against the real reducer and fails on the first rejection.
