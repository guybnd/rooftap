"use client";

import { useEffect } from "react";

/**
 * The offline page stands in for the page that was asked for, so it loads that
 * page once the connection is back. Not while a sheet is open over it: a
 * reload would wipe what is typed there.
 */
export function useReloadWhenBack(reload: () => void = () => window.location.reload()): void {
  useEffect(() => {
    const onOnline = () => {
      if (!document.querySelector('[role="dialog"]')) reload();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a test passes its own reload
  }, []);
}
