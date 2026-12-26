# Ludo

A classic four-player race-and-capture board game built on a 15×15 cross track.

## Players & Seats

- **4 players** seated clockwise around the board:
  - **Seat 1 — Red** (Sun emblem, top-left yard)
  - **Seat 2 — Blue** (Diamond emblem, top-right yard)
  - **Seat 3 — Yellow** (Star emblem, bottom-right yard)
  - **Seat 4 — Green** (Leaf emblem, bottom-left yard)
- Each player controls **4 tokens** (16 tokens total).

## Board Topology

- **4 Home Yards**: 4 dedicated yard slots per player (`yard-0-0..3` through `yard-3-0..3`).
- **52-Space Circular Outer Track**: `track-0` through `track-51`, traversed clockwise.
  - Seat start squares: Red `track-0`, Blue `track-13`, Yellow `track-26`, Green `track-39`.
  - **8 Safe Squares**: the 4 start squares (`track-0`, `track-13`, `track-26`, `track-39`) and 4 star squares (`track-8`, `track-21`, `track-34`, `track-47`). Tokens on safe squares cannot be captured and may share the space with any other tokens.
- **4 Colored Home Columns**: 5 private squares per player (`home-0-0..4` through `home-3-0..4`), entered after traversing 51 spaces on the outer track (progress step 50 turns into home column step 0).
- **4 Finish Zones**: `finish-0` through `finish-3` inside the central pinwheel.

## Turn Sequence

1. **Setup (automatic)**: All 16 tokens are placed into their owners' yard slots, and Seat 1 begins in `rolling`.
2. **Rolling**: The active player rolls the single 6-sided die (`d6`).
   - **Triple Six**: Rolling a `6` three consecutive times forfeits the turn immediately with no move; the die resets and play passes clockwise.
   - **Legal Moves**:
     - A token in the yard can only enter onto its player's start square on a roll of `6`.
     - A token on the outer track or home column can advance exactly the rolled number of spaces if it does not overshoot its finish zone (exact roll required to reach `finish`).
   - If no token has a legal move, the turn passes clockwise immediately.
   - Otherwise, play enters `moving`.
3. **Moving**: The active player chooses one legal token to move.
   - **Captures**: Landing on a non-safe outer-track space occupied by opponent token(s) sends those opponent token(s) back to open slots in their home yard.
   - **Victory**: Bringing all 4 of your tokens into your finish zone ends the game immediately. Players are ranked by finished tokens, then total track progress.
   - **Bonus Roll**: Rolling a `6`, capturing an opponent token, or bringing a token into the finish zone grants another roll (unless forfeited by a third consecutive `6`). Otherwise, play passes clockwise.
