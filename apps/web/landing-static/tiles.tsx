// Entry for the static Tiles page.
/// <reference types="vite/client" />
import { createRoot, hydrateRoot } from "react-dom/client";
import "../src/app/globals.css";
import "./fonts";
import { TilesPage } from "../src/components/landing/tiles-page";
import { mountHues, tilesProps } from "./shared";

mountHues();
const root = document.getElementById("root")!;
const page = <TilesPage {...tilesProps()} />;
// The build prerenders the page into #root (prerender.mjs), so hydrate it; a dev server starts empty.
if (root.firstElementChild) hydrateRoot(root, page);
else createRoot(root).render(page);
