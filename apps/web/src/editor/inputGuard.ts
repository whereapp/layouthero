/** Text fields and IME keep native editing. Editor shortcuts must not run there. */
export function isIsolatedKeyEvent(event: {
  target: EventTarget | null;
  isComposing: boolean;
  keyCode: number;
}): boolean {
  if (event.isComposing || event.keyCode === 229) return true;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.closest("[data-inline-editor]")) return true;
  return target.isContentEditable === true;
}
