// The door to the Assistant's pop-up chat, which grows out of the +. Any page
// or module can ask for it (the + itself, the capture sheet's Ask row, a tapped "Rooftap
// answered" banner or notification); the app's one popup host listens and
// opens. Without a host mounted, callers fall back to the full chat screen.

export interface AssistantPopupRequest {
  /** Open this conversation; leave out to resume the last one, or start fresh. */
  conversationId?: string;
  /** Start a new quick ask and send this at once. */
  ask?: string;
  /** Start a new quick ask even if one is open. */
  fresh?: boolean;
  /** Open a module helper's chat (module-helpers.ts), resuming this person's chat with it. */
  helper?: string;
  /** Plain Rooftap (from a helper): the last chat that was not a helper's, or a new quick ask. */
  plain?: boolean;
}

type PopupListener = (request: AssistantPopupRequest) => void;
const popupListeners = new Set<PopupListener>();

/** Opens the pop-up chat; false when no host is mounted (open the chat screen instead). */
export function openAssistantPopup(request: AssistantPopupRequest = {}): boolean {
  if (popupListeners.size === 0) return false;
  for (const listener of popupListeners) listener(request);
  return true;
}

/**
 * Asks the Assistant: in the pop-up chat over this page, or on the chat page
 * where the pop-up is not mounted. `go` opens a page of the app.
 */
export function askAssistant(go: (href: string) => void, request: { ask?: string } = {}): void {
  if (openAssistantPopup(request)) return;
  go(request.ask ? `/assistant/new?kind=quick&ask=${encodeURIComponent(request.ask)}` : '/assistant/new?kind=quick');
}

export function onAssistantPopup(listener: PopupListener): () => void {
  popupListeners.add(listener);
  return () => {
    popupListeners.delete(listener);
  };
}
