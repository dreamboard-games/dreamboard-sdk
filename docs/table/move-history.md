# Move history

Import `MoveHistory` from `@dreamboard-games/table` for a compact, turn-grouped move feed with icon slots, tones, and a reserved scrollable viewport (`--db-move-history-max-height`).

```tsx
<MoveHistory
  title="History"
  emptyMessage="Moves will appear here."
  groups={[
    {
      key: "turn-4",
      actor: "Sami",
      color: "#eab308",
      badge: "R3",
      entries: [
        {
          id: "m1",
          title: "Boarded you",
          detail: "1 die next turn",
          route: "E6 -> G6",
          tone: "bad",
          icon: <CrossedSwordsIcon />,
        },
      ],
    },
  ]}
/>
```
