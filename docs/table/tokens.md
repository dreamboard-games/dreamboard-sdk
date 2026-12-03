# Table styles

Import `@dreamboard-games/table/styles.css` in your UI stylesheet. Put game-wide token overrides on `:root` so portalled previews and menus inherit them.

- Table: `--table` (terracotta `#a34f36`), `--table-foreground` (ivory, 5.4:1 on the table) and `--brand` for accents. `.db-table` paints a surface with them, and its buttons turn ivory with dark text, or ivory-outlined.
- Cards: one width per place, `--card-w-hand`, `--card-w-table`, `--card-w-opponent`, `--card-w-pile` and `--card-w-preview`, sized by the viewport's shorter side. Each place sets `--card-w` for the cards inside it. `--card-aspect` matches your card art.
- States: `--playable`, `--selected` and the `--dimmed` filter.
- Elevation: `--elevation-rest`, `--elevation-lift` and `--elevation-drag`.
- Motion: `--duration-quick`, `--duration-base`, `--duration-shake` and `--ease-out`; `cardSpring` in `card.tsx` is the matching Motion spring.
- Type: `--text-caption` to `--text-display`.
- Seats: `--seat-1` to `--seat-6`, each at least 3:1 against the table, selected with `data-seat`.
- Keys: `.db-kbd` draws a `<kbd>` as a keycap in the surrounding text colour, so it reads on menus and on the table. Keep the `event.key` text, such as `f` or `Enter`; a letter shows in capitals. Action menus and draw piles mark their shortcut keys with it.

State styling uses the separate `translate`, `rotate` and `scale` properties, so it never fights a Motion transform. With reduced motion, shakes and transitions stop.
