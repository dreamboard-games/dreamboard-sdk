# Six tabletop prototype workflows

Sign in to Dreamboard through your MCP client and use a saved, actively synced project. Each quoted prompt is a starting point. Review the first few cards before expanding a set. The [tool reference](tools.md) lists the calls an assistant can use.

## Trading card game

**Goal.** Build a two-player trading card game (TCG) and test whether shields make a creature duel last too long.

> Start with two card types, creatures and tactics. Creatures have cost, power, health and an ability. Give each player six creatures and two tactics. Show me the smallest shield card next to the longest ability before you fill both decks.

Choose a starting design with `list_templates` and `remix_template`, or use `create_project`. Use `create_card_type` and `update_card_type_template` for reusable layouts. Review sample faces with `preview_cards`, then use `import_cards` for the set. Write the payment, damage and shield timing in the rulebook.

> After I approve Customise, implement “prevent the first point of damage each turn.” Check that a second hit deals damage and that the shield resets next turn.

**Output.** A small saved card set and rulebook for manual play. For enforced abilities, confirm the one-way `customise_project` step, edit the game source and check the resulting commit with `read_build_status`. Card ability text alone leaves enforcement to the players.

## Deck-building game

**Goal.** Find out whether players can afford an upgrade by turn three.

> Give each player a ten-card starter deck with seven copper and three blanks. Make three market piles: a two-cost draw card, a four-cost silver and a six-cost victory card. Deal five. Purchases go to discard. End the game when the victory pile empties.

Create representative market cards with `create_card`, then set quantities and costs with `update_card`. Use `update_table_setup` to lay out starting piles and player zones. Record the buy, discard and reshuffle order with `update_rulebook`.

> Let us play three opening turns. After we report what each player bought, change only the silver cost and prepare a second table.

**Output.** A repeatable starting table and a comparison the designer can run with players. In Free Play, players pay and reshuffle manually. A coded version can track currency and reject unaffordable purchases.

## Trick-taking game

**Goal.** Check whether a three-player, four-suit deck rewards following suit.

> Make 24 cards, ranks one to six in four suits. Deal eight each. Players must follow suit if they can. Highest card of the led suit wins; the winner leads next. Give the last trick a two-point bonus.

Start from a suited template, review a face from each suit, and write the scoring example with `update_rulebook`. For code-enforced play, confirm Customise and use `read_project_source` and `apply_project_changes` to implement legal plays and scoring.

> Set up one hand where the player can follow suit and one where they are void. Test both and check that the eighth trick scores the bonus exactly once.

**Output.** Saved cards and rules, plus named test cases for a coded prototype. A coding client can run the game’s reducer tests in its workspace. The [Hearts reference game](../../examples/reference-games/hearts) demonstrates a complete implementation with seat-specific views.

## Traditional board game

**Goal.** Try a short delivery route before investing in a full illustrated board.

> Make a route of six stops. Give each player a pawn represented by a coloured card, two delivery cards and a score counter. On your turn, move one stop or deliver at your destination. First to three deliveries wins.

Use `create_card` for location and pawn cards, `update_table_setup` for their starting positions and counters, and `update_rulebook` for turns and victory. Open a saved table and play through one delivery. For a custom board, use the [Hex reference game](../../examples/reference-games/hex-network-trading) to see how a developer can model board spaces and legal actions in game code.

**Output.** A manual tabletop prototype with visible positions and scores. Players move their pieces and check destinations in Free Play. A manufactured board and shaped tokens need their own physical production work.

## Print-and-play cards

**Goal.** Print a legible test deck on a home printer.

> Show me our longest rules text at the actual layout proportions. Then prepare a one-of-each A4 proof sheet with crop marks. I want to check it before printing all the duplicates.

Inspect representative faces with `preview_cards`. Correct shared type or layout with `update_card_type_template`. Use `get_export_link` for the saved revision and print settings. Open the link as the project owner, review Studio’s export preview and download the PDF. Print a test sheet at actual size before cutting or committing to duplex backs.

**Output.** A reviewed proof sheet downloaded in the browser. Check text size, trimming and front/back alignment on the intended printer. The MCP response is a link to export settings.

## Browser playtest with friends

**Goal.** Invite two friends to test the saved version everyone agreed to try.

> Use our saved table setup. Prepare this revision for a three-player browser playtest and tell me when it is ready to open.

Read the saved revision with `read_project`. Use `get_playtest_link` to prepare it. For a customised project, wait for the matching build and repeat the same pending request until complete. The owner opens the returned link, signs in, creates the room and shares the room invitation with the other players.

> After our session, I'll give you the two turns where the rules were unclear. Show me the proposed rulebook changes before saving them.

**Output.** A browser room for human playtesting. Free Play leaves enforcement to the players. A customised game executes the prepared game code. A developer can separately run seeded scenarios and fuzz checks on that code to exercise legal moves. Testing whether a strategy is fun or balanced still takes an experiment and interpretation.
