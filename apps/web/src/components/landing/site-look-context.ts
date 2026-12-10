"use client";

import { createContext, useContext } from "react";
import { DEFAULT_SITE_LOOK, type SiteLook } from "./site-look";

/** The look the page wears now. The look switch provides it; until then every page is Pop. */
export const SiteLookContext = createContext<SiteLook>(DEFAULT_SITE_LOOK);
export const useSiteLook = () => useContext(SiteLookContext);
