/** Text entry owns bare-letter shortcuts, so window-level handlers stand down over it. */
export function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    Boolean(target?.isContentEditable)
  )
}

/** A sheet covers the page it was opened from; shortcuts must not act on what is behind. */
export function dialogOpen(): boolean {
  return document.querySelector('[role="dialog"]') !== null
}
