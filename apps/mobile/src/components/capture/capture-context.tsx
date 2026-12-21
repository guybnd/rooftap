// HOUP-136: native port of apps/web/src/components/capture/capture-context.tsx's
// CaptureProvider/useCapture. Just open/close state — unlike web, this does NOT
// own an online flag: CaptureSheet reads useDataCache().isOnline directly, so
// there's no navigator.onLine equivalent to poll here.
//
// The actions sit in their own context and never change, so a caller that
// only opens the sheet (the tab bar's +) does not render again each time the
// sheet opens or closes. useCapture() still gives both.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

interface CaptureActions {
  openCapture: () => void;
  closeCapture: () => void;
  setOpen: (open: boolean) => void;
}

interface CaptureContextValue extends CaptureActions {
  open: boolean;
}

const NO_ACTIONS: CaptureActions = {
  openCapture: () => {},
  closeCapture: () => {},
  setOpen: () => {},
};

const CaptureOpenContext = createContext(false);
const CaptureActionsContext = createContext<CaptureActions>(NO_ACTIONS);

/** Open, close and set: the same object for the provider's whole life. */
export function useCaptureActions(): CaptureActions {
  return useContext(CaptureActionsContext);
}

export function useCapture(): CaptureContextValue {
  const open = useContext(CaptureOpenContext);
  const actions = useContext(CaptureActionsContext);
  return useMemo(() => ({ open, ...actions }), [open, actions]);
}

export function CaptureProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  const openCapture = useCallback(() => setOpen(true), []);
  const closeCapture = useCallback(() => setOpen(false), []);
  const actions = useMemo(() => ({ openCapture, closeCapture, setOpen }), [openCapture, closeCapture]);

  return (
    <CaptureActionsContext.Provider value={actions}>
      <CaptureOpenContext.Provider value={open}>{children}</CaptureOpenContext.Provider>
    </CaptureActionsContext.Provider>
  );
}
