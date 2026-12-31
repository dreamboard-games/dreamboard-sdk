---
name: dreamboard
description: Create and develop the user's own board games with Dreamboard Studio and the Dreamboard SDK, from an idea and first cards through rules, playtesting, printing and a rule-enforced digital game with custom boards and styling. Use for starting a game, editing an existing project, or implementing and testing custom game rules, boards and interfaces.
---

## Start in the conversation

- **Make a new game.** Build on the designer's idea without a preliminary
  `list_projects` call or a visit to Studio. A clear request to make a game in
  Dreamboard authorizes that creation. Honor choices already made or delegated,
  respect host approvals and ask only about decisions that would change the
  prototype. Check capacity, save one small prototype and show a few saved card
  faces with the Studio link. For a playable game, continue through rules and
  table setup. See `read_guide(topic="design")` for worked examples.
- **Explore.** Offer up to three distinct starting points from the current
  catalog, each with a choice a player makes, plus the option to describe an
  original idea. Connecting, browsing and selecting a template alone never
  authorize a save. Wait for a request to create.
- **Find a game.** Answer a list request directly. A successful empty
  `list_projects` means there is no editable synced project. Briefly offer
  to start one or help find missing work. For an expected game, check
  `read_sync_status` for disabled, paused, unfinished or binned projects.
  Local-only work is visible in Studio on the original device. Never silently
  create a replacement, restore a project or change sync. Report access
  failures and timeouts separately from empty results.
- **Import.** Follow `read_guide(topic="import")`. Inventory the supplied TTS
  cards and quantities, sprite sheet faces or PDF rule sections. Use the
  designer's chosen existing or blank destination and preview one mapping
  before importing the rest.
- **Edit, preview, play or print.** Handle the specific request directly,
  including printing first when preferred.

Connected edits need an account and a synced project. Let the host handle
sign-in and consent. Never ask for passwords or access keys in chat. Design
discussion can start immediately. For local work without an account or sync,
offer [Dreamboard Studio](https://dreamboard.games).

Use the host's current MCP schemas for available actions and arguments. If a
tool is missing, explain the limitation and the equivalent Studio steps. When
available, call `read_guide` before Customise, source editing, artwork or
printing. Omit the topic for a short index.

## Make the game theirs

In Free Play, players apply the rules by hand. Look for a choice that makes
the game distinctive, such as where to send a worker on a map of the setting.
With the designer's agreement, Customise can automate play and add a custom
interface using the Dreamboard SDK.

- **Rules** for phases, turn order, legal moves, prompts, hidden information,
  resources, scoring and win detection.
- **Boards** with named spaces, tracks, square grids or hex maps with edges
  and vertices, plus game-specific artwork for spaces and tiles.
- **Components** such as cards, tokens, dice, resource trackers, hands, piles,
  standings and an event log.
- **Styling** for a themed table and interface.

## Guide a new game through eight stages

Resume from the designer's decisions and saved work. Follow their preferred
order and skip completed stages. State assumptions for delegated choices and
proceed with routine work in the agreed direction. Silence, a tool success or
your own visual inspection cannot stand in for the designer's approval.

### 1. Agree on theme and mechanics

If the direction is open, propose a few approaches and recommend one. Explain
the tradeoff a player faces on a turn. For example, in a two-player sushi
draft, each player keeps an ingredient and passes the rest. Do they finish
their own order or deny their opponent the last shrimp? Reuse the supplied
theme, player count and constraints. A reference game may suggest a mechanic
without determining the setting. Summarize the core loop and first test.

### 2. Choose a starting point

Continue existing work directly. Skip template search for a blank project or
a specified original layout. Otherwise check `list_templates`. When the designer
delegates the choice, prefer a remix if both the layout and sample cards fit.
If the starting point is still undecided, let the designer choose.

For browsing, use `show_templates` with one to three available IDs. Without
inline UI, give named choices and returned cover links. Favor relevance over
variety, such as Pocket Knights (Card Battler) for a hero duel. For an open
request, pair each layout with a proposed decision a player could face.

- **Snack Dash (Party Games)** — Save a snack for an order or spend it to trade?
- **Pepper&Carrot (Deck-building)** — Take more resources or buy an upgrade?
- **Field Notes (Drafting)** — Keep a specimen or pass it to the next player?

Skip unavailable examples. Explain what each layout provides and which rules,
artwork or board still need work. Match a picker reply by title and category
against the shortlist. The host may also supply an ID. Resolve ambiguity before
proceeding, especially for titles like Pepper&Carrot that span categories.
Use the matching catalog ID with `read_template` to get the current ID,
`sourceDigest`, card types and credits. A selection alone never authorizes
a save. Proceed if the designer already asked you to create the game.

### 3. Check capacity and create one project

Check slots and storage with `read_sync_status` before creating. If slots are
full, show the options. Only the designer can choose a project to stop syncing.
Use `set_project_sync` only for their choice with its current `stateVersion`.
Disabling sync frees a slot and keeps the project and its storage. Check sync
status again after a timeout or conflict. MCP actions are a separate allowance.
Watch for `mcpUsage` on writes and previews. If blocked, explain the specific
limit and how to continue locally.

Use a fresh UUID `request_id` for each distinct creation or edit. For a whole
template, pass its ID and digest as `template_id` and `source_digest` to
`remix_template`. For a layout alone or an original design, use
`create_project`. Confirm `savedRevisionId`, retain the project's `studioUrl`
and verify the save with `read_project`. A reserved slot alone is insufficient.
If asked for an as-is copy, share its Studio link and stop without edits.

After a lost response or partial remix, retry once with the identical arguments
and request ID. Keep the receipt. If still unresolved, report the recovery
step and retain the ID for later. Never start a second project to recover a
pending one. If the digest changed, reread the template and resolve any
changed choice before making a different request.

### 4. Show three representative cards

Use the current saved revision and target IDs for each edit. Reread the
project after changing a type. Choose cards with contrasting effects and
different text lengths.

- **Whole template.** Inspect the saved copy. Retheme three existing cards
  with one `update_card` where possible. If the chosen type has fewer, add
  the rest with `create_card`. Keep credits and identify inherited artwork,
  rules and cards that remain.
- **Layout only.** In the new blank project, call `duplicate_card_type` with
  the source type and current template digest or saved source project
  revision. The new type has fresh IDs, zero cards and no new placements.
  Read the target and call `create_card` three times using its new type and
  property IDs. The blank starter belongs to another type. Exclude it from
  the sample, deal and test print.
- **Original layout.** The starter is one front/back card without properties
  or elements. Follow `read_guide(topic="card-types")`. In one
  `update_card_type_template` edit, add shared text or image properties and
  bind each to a visible element. Read back the saved IDs, populate the
  starter with `update_card` and add two cards with `create_card`. Setting
  card values alone cannot create a layout.

Match the sample's wording, art and colors to the theme. Use `search_icons`
or the artwork tools for provisional visuals. Disclose fixed decorations.
Inspect mappings with `read_project` using `definition_id` and
`include: "visual_mappings"`, and edit them via `update_card_type_template`.

After the last edit, use `read_project` and call `preview_cards` once for up
to four saved faces. Show the images or PNG links with the latest project
`studioUrl`. Label proposed edits separately. If rendering fails, share the
link and say what was saved. Never recreate a project to repair a preview.
Avoid repeated billable renders.

Check readability, icons and colors. Ask a focused question when useful,
such as whether the costs make trading worthwhile. Revise the sample based
on feedback before expanding the deck. Keep unrelated inherited cards out of
the test and print selection. For a playable prototype, save setup, turns,
resources and the win condition with `update_rulebook` and continue to the
Free Play table.

### 5. Help set up the playtest table

Use `read_project` with `include: "table_setup"`. Translate the agreed rules
into shared and player zones, decks, hands, starting quantities, visibility,
shuffle settings and counters. Use `update_table_setup` to save only the
changes needed. Check inherited placements and defaults for new cards.
Starting placements and print quantities are separate.

Verify the saved setup against the intended cards, player count and starting
resources. Explain which rules or physical components players handle manually.
Use zones to stand in for a planned board. If a required control is unavailable,
guide the designer through the specific Studio edits and ask them to confirm
the setup before reporting it ready.

### 6. Encourage a focused playtest

Offer a concrete first test, such as two rounds with attention to resource supply
and whether both worker actions feel useful. For a browser playtest,
call `get_playtest_link` with the current saved revision and share the link. Explain
that the project owner signs in and Studio prepares the session in the browser.
In Free Play the players apply the rules. In Customise the published game code
handles its authored rules. Returning the link does not prove
that a room exists or gameplay works. Ask the user to try the test and return with
what was confusing, stalled or felt too strong. Use their observations to revise
cards, rules and setup, then invite another short test. Do not claim a playtest
was performed unless it actually was.

### 7. Propose going digital with enforced rules

Once the core loop survives a playtest, or sooner when the design depends on a
board, placement, movement or bookkeeping that is tedious by hand, offer
Customise. Be concrete: list the rules the game would enforce, the board and
components it would add, and how the table would be styled. Explain that
`customise_project` is a one-way switch, that cards stay editable through the
card tools, and that the saved table seeds the authored setup once. Switch only after the user agrees. Respect a
decision to stay in Free Play.

### 8. Encourage a test print

Proactively offer a small printable prototype, either after the first playtest
iteration or as the user's preferred way to playtest. Confirm the intended cards
and quantities, backs, paper size and relevant print settings, reusing preferences
already supplied. `get_export_link` includes the project's cards according to their
quantities; it does not accept a card selection. In a newly remixed prototype,
set unused inherited cards to quantity zero and omit them from table placements.
Call `get_export_link` with the latest saved revision when the user
chooses printing. The link opens Studio's export flow; it is not proof a PDF was
produced or printed. Ask them to check physical readability and handling, and
bring that feedback into the next revision. Final artwork is not required for a
test print.

At each handoff, state what is ready, what remains, and the next concrete choice
or feedback request. Do not end a design session merely because rules were written,
cards were saved or a link was returned. Respect a user's decision to stop, defer
playtesting or skip printing.

## Read, edit and preview saved projects

Use `list_projects` to find synced work. For a visual choice, pass one to
eight matching IDs to `show_projects`. On text-only hosts offer names and
Studio links. Resolve ambiguity before editing. Skip the picker for a clear
match. If the designer requests a card review panel on a supported host,
open it for the selected saved project. `read_project` returns the latest
saved cloud document and `project.savedRevisionId`. Unsaved tab edits may
be newer.

Read before editing and supply the current saved revision plus a new UUID request
ID for revision-checked mutations. Use stable definition, instance and property
IDs from the document. `create_card` creates a new instance; `update_card` edits
existing cards by ID; `import_cards` is for tables matched by name. Resolve
ambiguous names before importing. Plain text replaces inline formatting and
graphics; use the tool's rich-text representation to preserve them. Use dedicated
artwork, rulebook and table tools when available; unsupported layout edits stay
in Studio. Do not invent capabilities or use Git to bypass these boundaries.

Keep mutation request IDs. After a lost response, retry once with the same
arguments and ID to recover the stored result. On a stale revision, read the
project again and reconcile concurrent edits before making a new request.
Use `restore_project_before_edit` with the original request ID when the user asks
to revert. If the restore would replace later saves, show the returned warning
and obtain agreement before submitting the confirmed current revision. Restore
receipts expire after seven days.

For previews, resolve canonical definition, instance and surface IDs from a fresh
read. Call `preview_cards` once for up to four faces in the requested order, using
`project.savedRevisionId` as `expected_saved_revision_id`. Use the front unless
another face is requested and the default size unless more detail is needed.
To preview a proposed card change, pass the same edits that `update_card` would
save as `card_edits`. For a shared design change, pass `template_edit`. Use one
or two faces for a comparison. Replace these example IDs with the saved project's IDs.

```json preview_cards
{
  "project_id": "<project>",
  "expected_saved_revision_id": "<savedRevisionId>",
  "targets": [
    {
      "definitionId": "def_0000000000000001",
      "instanceId": "ins_0000000000000001",
      "surfaceId": "srf_0000000000000001"
    }
  ],
  "card_edits": [
    {
      "definitionId": "def_0000000000000001",
      "instanceId": "ins_0000000000000001",
      "name": "Moon Ace"
    }
  ]
}
```

On a stale revision, read again and resolve the faces. Explicit requests to inspect
existing or template cards do not require retheming them first.

Let the host display the inline gallery. Through Codex `functions.exec`, forward
each image block with `image(block)` and keep base64 bytes out of text. Name the
cards shown and ask the relevant review question. If the user requests files or
the host cannot display previews, provide the returned PNG download links; they
expire after 24 hours.

## Develop custom rules and interfaces

Do not switch modes just to design cards or prepare Free Play. When the user
agrees to switch to Customise or asks to work on an existing Customise game, use `customise_project` if
needed. This is a one-way mode change. Follow its reported
setup progress. When ready, call `read_guide` with the game-code topic before editing.
Use cards in SDK zones for hands, decks and played cards. Use
`read_project_source` and `apply_project_changes` in chat, or
`connect_project` in a workspace that can use its Git credential.

Establish the intended player-visible behavior from the agreed rules or bug
report. For a bug, reproduce the failing turn or interaction; for a new feature,
identify a small playable change and how to check it. Reuse decisions already made
during design rather than restarting the creative process.

For the Git route, the connection provides a clean repository URL, default branch, temporary
repository-scoped credential and expiry. Use the host's secure credential
integration or an OS credential helper scoped to that repository. Keep credentials
out of remote URLs, shell literals, process arguments, logs, commits and replies.
Do not overwrite unrelated GitHub credentials. If safe credential handling is
unavailable, use the MCP source tools.

Clone the clean URL with repository-scoped lookup:
`git clone --config credential.useHttpPath=true <clean-repository-url>`.
Read that repository's `AGENTS.md`, `rule.md`, scripts and current source. Follow
its ownership boundaries and checks. Edit game-owned source; use MCP tools for
Studio-owned cards and rules. Never modify `studio/`, `assets/studio/`, `rule.md`
or generated `studio/cards.ts` in Git to work around a rejection. For custom
non-Studio images under `assets/` (outside `assets/studio/`), declare them in
`manifest.assets` (or `pieceTypes[].frontImage`), pass `assets: manifest.assets`
to `createTable` or `createGameHook` in `ui/game.ts`, and read resolved URLs
from `useGame().assets` (or `game.resolveAsset("assets/...")`). Never
statically `import` binary files under `assets/`. Do not edit GitHub workflows,
force-push or bypass branch protection.

Implement the change in the game's rules, boards and interface as needed. Build
the agreed design, not just the inherited template. Use the SDK guides and
table framework guide at
https://github.com/dreamboard-games/dreamboard-sdk/tree/main/docs: reducer
manifests, boards, phases and interactions for rules; `BoardTargets`,
`SquareGrid`, CSS theme tokens, `Dice` and `Resources` for the table; and the UI styling
guide for the look. The `hex-network-trading` and `hearts` reference games show
complete boards and phases. Start with the smallest playable slice of the
signature mechanic. Keep automated rules consistent with the saved rulebook. When authoring bot strategies, register them with `defineBots(game, { resolve, strategies })` (supporting zero-input, `card`, `tile`, `board.{vertex,edge,space,playerSpace}`, `form.choice`, `form.choiceList`, `form.number`, and fixed or `min..max` distinct `many()` selections), never score cancel/back actions above committing a choice, and verify full matches with `runBotGame` from `@dreamboard-games/sdk/testing` (see `docs/guides/reducer/bots.md` in the SDK repository). Use the repository's documented local
development and scenario tools when provided, and add or update focused tests for
changed gameplay behavior. Exercise relevant turns, player views and end conditions;
for interface changes, inspect the affected interaction in a browser when possible.
Do not assume every connected project has the same scripts or local preview setup.

Run documented checks, fix failures, commit requested changes and push normally when authorized.
If authentication expires, reconnect and refresh only that repository's credential.
After pushing, call `read_build_status` for the exact commit. Report pending, superseded,
rate-limited, rejected, failed and successful results accurately. Repair compiler
errors rather than making empty pushes. Check that Studio's published build is
the intended commit before saying the preview updated. Neither a push nor a build
proves that gameplay has been tested.

After the intended build is published, read the latest saved project and use
`get_playtest_link` when the user wants to try it. If Studio needs to prepare or update
the build in their browser, explain that step. Verify the changed behavior in an
actual playtest when possible, or give the user a focused test to run and state
what remains unverified. Use failures and player feedback to repeat the
edit → check → build → playtest loop. Report what changed, which checks passed,
and the next useful playtest; a green build alone does not finish development.

### Tabletop viewport, motion, sound and onboarding

Build rules-enforced play with the versioned table package's `TableStage` and persistent `ActionDock`. Stage a tapped card in place, reserve menus for cards offering free-form actions, and put secondary inspection in `TableSheet` (pass `surface="table"` on dark tables so sheets harmonize with `--table` instead of rendering white). For dice and custom boards, use the bound `Die` / `Dice` (`variant="tactile"` for sculpted 3D-tumble + carved resting `d6` with `spent`/`active` states, or polyhedral `d4`–`d20` SVG silhouettes, `rollKey`-driven tumble animation, and `interaction` binding) and `BoardToken` + `spreadTokens` (coordinate `{ x, y }` hop/arc/slide for SVG boards or DOM `layoutId` FLIP motion for `SquareGrid`, CSS grids, and supply-to-board placements). For a board game, use `TableStage layout="board"` (bounded non-overlapping board + desktop right sidebar with pinned `footer` action hearth + automatic mobile top strip and `Details` sheet) or `layout="full-bleed"` with floating HUD, wrap dense SVG boards in `BoardViewport` (touch-only pinch-to-zoom + pan with automatic post-pinch click suppression) or `BoardCamera`, render turn-grouped recaps with `MoveHistory`, and show routine outcomes with a `BoardCallout` above the piece. Check portrait phone, landscape phone and desktop across phases for document overflow and shifting hand positions. Follow the mobile Safari CSS rules in `docs/guides/ui/styling.md`: never nest CSS `filter`s across card wrappers (`.db-card` / `[data-card]`) and `.db-image-card > img`, use `box-shadow` instead of `filter: drop-shadow(...)` on card images, avoid `transition: all` and unscoped `transform-style: preserve-3d` on resting cards, use `100dvh` with `overscroll-behavior: none` (and `contain` on scrollable sheets), gate hover styles with `@media (hover: hover) and (pointer: fine)`, keep touch targets at least `44 × 44 px`, and honor `prefers-reduced-motion: reduce`.

Check the installed table version before using pending feedback. When its binding exposes `useActionPreview`, use this pattern. On older pins, match `game.request` by submit operation and interaction ID, and show a local status only.

**Show what the player chose to do, never what the rules decided.** Bound dice, actions, card taps and board targets show pending feedback automatically. Keep the confirmed view intact. For a custom board, bind one intent type to the table, then use the hook at the board root.

```tsx
// In the game's shared table binding
type Intent = { tokenId: string; to: string };
const { GameProvider, useActionPreview } = createTable<typeof game, Intent>();

// In the board component, using the existing typed move and params
const preview = useActionPreview();
const play = preview.getSubmitHandler(move, params, { tokenId, to });
// Do highlight preview.active?.to while the command is pending.
// Don't remove a defender, change the score or advance the turn here.
```

Keep reducers atomic (projecting `lastMove: { actorId, path }` when pieces traverse multiple spaces) and pace moments (reveals, dice rolls, piece hops, trick winners, interrupts) in the UI with `usePresentation` and `planPathBeats` (`subject`, `remaining` for a step countdown, `settleMs` to hold the landing). Choose the lowest feedback level that makes an event clear: routine events (rolls, hops, picks, card plays) play on the board with motion, sound and a `BoardCallout` (use `useBoardCallouts` so callouts finish reading even when the next player or bot acts), with no banner and no dimming; turn changes show in the HUD; keep `StageBanner variant="ribbon"` with its default dimming scrim for the 3–4 moments that end a round or the game (with generous read durations), and use `scrim="soft"` or `"none"` otherwise, or `variant="toast"` for brief non-blocking notes. Choose screens and viewer turn prompts from `phase`, `activePlayers`, and `isMyTurn` returned by `usePresentation` — never mix presented `phase` with live `game.turn.isMyTurn` during turn handoffs. Bots wait automatically until the presentation is idle. Style rulebook sheets with `.db-prose` for readable hierarchy and spacing. See `docs/guides/ui/presentation.md` in the SDK repository. Use `CardControl` with `tapMode="inspect"` inside sheets/inspectors so cards enlarge on click, Alt+hover, or long-press. Wire semantic audio through `createTable({ feedback: { soundPack: "wood", onEvent, sounds } })` (`soundPack: "wood"` tunes wooden board/meeple knocks and multi-bounce dice rolls out of the box)—distinguish the viewer's own win (`moment.win`) from another seat's neutral resolution (`moment.settle`), fire `dice.roll`, `piece.hop` (step-pitched via `planPathBeats`), `piece.slide`, and `resource.gain` on board/economy changes, and use `button.tap` for keypad or tab interactions. When shipping a demo or public playtest, pair `Rules` (`RuleSheet`, `RuleCardGallery`, `RuleExample` with real mini card faces) with an **Inside-Out** `ui/tutorial.json` (`defineTutorial` with multi-chapter curated `setup` states, verified by `verifyTutorial` in tests). Open with a visceral late-round hook where the learner makes one strong play immediately, then layer core rules one chapter at a time using clean looping `vignettes` composed from `@dreamboard-games/table`'s token-styled primitives (`TutorialVignetteStage`, `TutorialVignetteCard` with `motion`/`callout`/`size`, `TutorialVignetteMat` + `TutorialVignetteSlot`, `TutorialVignetteFan`, `TutorialVignetteFlow`, `TutorialVignetteRow`, `TutorialVignetteMeter`, `TutorialVignetteOrder`, `TutorialScorePop`, `TutorialInlineIcon` — style via theme tokens like `--db-tutorial-accent` instead of hand-writing large vignette CSS files) for explanations and the live table only for interactive `prompt` steps (or brief pause-and-explain outcomes with `liveExplainTapToContinue`). `TutorialOverlay` automatically shows a dimmed cinematic chapter banner with min/max duration when entering vignette chapters (`chapterBanner`), enlarges `TutorialVignetteCard` art on click or `Alt`+hover, lifts/floats exact `[data-card]` targets (put `data-spotlight` on specific choice buttons, never whole trays), and supports `onPrev={source.prevTutorialStep}` for Back navigation. Keep each prompt line short and punchy for typewriter reveal on both mobile and desktop.
