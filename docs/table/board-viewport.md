# Board viewport

Import `BoardViewport` from `@dreamboard-games/table` to wrap SVG boards that need touch pinch-to-zoom and pan on phones without interfering with desktop clicks or triggering accidental taps at the end of a pinch.

```tsx
<BoardViewport
  width={880}
  height={880}
  ariaLabel="Nordic game board"
  onBackgroundClick={() => setSelected(null)}
>
  {({ guardClick }) => (
    <>
      <BoardMap />
      {spaces.map((space) => (
        <g key={space.id} onClick={guardClick(() => selectSpace(space.id))}>
          ...
        </g>
      ))}
    </>
  )}
</BoardViewport>
```

## Behaviour

- **Desktop mouse pointers**: zoom and pan are disabled by default (`desktopZoom={false}`) and floating zoom controls stay hidden on desktop fine pointers.
- **Mobile & touch pointers**: supports 2-finger pinch-to-zoom, 1-finger pan when zoomed, and floating `−` / `%` / `+` buttons.
- **Pinch-end protection**: dropping from 2 fingers to 1 never jumps into single-finger pan, and `guardClick` (plus `onBackgroundClick`) suppresses synthetic clicks for `380 ms` after any pinch or pan gesture finishes.
