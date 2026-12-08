# Teach a game from the lobby

Keep illustrated rules in `ui/rules.tsx`. Render a `RuleSheet` with a title and one `RuleSection` per idea. Use `RuleCardGallery` for card faces from the game's own assets, `RuleExample` for a captioned legal or illegal move, and `RuleCallout` for scoring. The host can open the rules before a game has started.

Place a guided lesson in `ui/tutorial.json`. The host runs setup and scripted actions in a fresh local game using the lesson's player count, seed, and options. Seats are numbered from one in turn order. Choose a short path that the ordinary reducer actually accepts. Use the client interaction ID and literal parameters for each action. For a concealed card, tile, or board space whose identity changes per session, set `"params": {}, "targetIndices": { "tile": 0 }` to choose the first eligible target for that input in the acting seat’s current projection. A list of indices selects multiple targets.

```json
{
  "title": "Your first turn",
  "estimatedSeconds": 45,
  "setup": { "players": 2, "learnerSeat": 1, "seed": 7 },
  "steps": [
    {
      "kind": "explain",
      "message": "Score by adding tokens.",
      "banner": { "title": "Round one", "tone": "accent" }
    },
    {
      "kind": "prompt",
      "message": "Add two tokens.",
      "spotlight": "add-tokens",
      "action": {
        "seat": 1,
        "interactionId": "add",
        "params": { "amount": 2 }
      },
      "wrongHint": "Choose two for this example.",
      "onWrong": "rewind"
    }
  ]
}
```

Set `estimatedSeconds` to a positive whole number for the length of the lesson. An explain step can add a `banner` with the same title, optional subtitle, tone, and seat ID as a presentation beat. The coach shows it alongside the narration.

On a prompt, `onWrong` defaults to `"block"`. A different legal move shows `wrongHint` and leaves the game at the prompt. Choose `"rewind"` to let the learner see that move play out briefly. The host then restores the game to the start of the prompt and shows the hint so the learner can try again.

Pass the JSON through `defineTutorial` from `@dreamboard-games/sdk` in the UI. Supply that lesson and the host's current progress to `TutorialOverlay`. Mount it in a reserved part of the table, label the target control with `data-spotlight="add-tokens"`, and supply localized button labels. Its Next, Replay, and Exit callbacks request the corresponding host actions.

In a reducer test, call `await verifyTutorial(game, lesson)` from `@dreamboard-games/sdk/testing`. It submits each setup action, learner prompt, and scripted move in sequence and reports the first rejection. Closing or replaying the lesson leaves the player's live game and saved moves intact.

In the iframe entry, advertise the surfaces the game renders and route the negotiated mode while the provider stays mounted. This example passes the coach into the game's `TableStage` overlay slot. The authored `Rules` component reads illustrations through the source's asset resolver. It can render as soon as the host initializes the iframe, before the first gameplay frame.

```tsx
import { useState } from "react";
import {
  defineTutorial,
  iframeSource,
  type PluginLaunchMode,
  type TutorialProgress,
} from "@dreamboard-games/sdk";
import { TutorialOverlay } from "@dreamboard-games/table";
import { GameProvider } from "./game";
import { Table } from "./table";
import Rules from "./rules";
import definition from "./tutorial.json";

const lesson = defineTutorial(definition);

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
                onNext={source.nextTutorialStep}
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
