/**
 * The mono mark from `assets/pyxis-icon-mono.svg`, transcribed to JSX rather than imported:
 * its `currentColor` fills only resolve while the SVG lives in this document, and behind an
 * `<img src>` they would inherit from a document that has no theme. Keep the two in step.
 */
export function PyxisMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={className}>
      <path d="M33.5 52 L33.5 14 L54 52 Z" fill="currentColor" />
      <path d="M28.5 52 L28.5 24 L10 52 Z" fill="currentColor" />
      <path d="M8 57 L56 57" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      <path
        d="M46,6 C47,12.8 48.2,14 55,15 C48.2,16 47,17.2 46,24 C45,17.2 43.8,16 37,15 C43.8,14 45,12.8 46,6 Z"
        fill="currentColor"
      />
    </svg>
  )
}
