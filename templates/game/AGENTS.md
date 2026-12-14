# Game UI

Keep the game inside the starter's viewport-sized TableStage. Use the top strip for seats, the arena for phase content, and the persistent ActionDock for primary actions. Test the busiest phase in portrait, landscape and desktop with no document scrolling.

Put header controls in the docked TableStage's `top` slot. It leaves the top corners clear for Studio and mute automatically. Keep custom overlays clear of both 44 × 44 px corners or use `:root { --db-host-controls: row; }` for a separate host row.
