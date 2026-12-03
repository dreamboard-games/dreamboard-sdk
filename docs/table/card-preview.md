# CardPreview

Import `CardPreview` from `@dreamboard-games/table`.

`CardPreview` takes `via` (`hover` for Alt/Option, `hold`, or `action`), the inspected card's `anchor` and its face as children. Alt/Option and hold previews close on release and do not take focus. Action inspection uses a Base UI dialog with a Close button, Escape dismissal, and focus return to the card. `--card-w-preview` is constrained to the viewport. Render only visible faces; concealed cards are never revealed by inspection.
