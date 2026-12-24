"use client";

// The files pinned to the top of Documents (HOUP-1138, Guy's extra 6 of Dec 23
// 2026), over the folders. The page draws each one, with the file's own menu.
// Phone twin: PinnedRow in the app's folder-ui.tsx.
import { Fragment, useState } from "react";
import { cappedCards, PINS_SHOWN, type UnifiedDocument } from "@homeup/core";
import { DocumentsSectionLabel } from "./folder-browser";
import { ShowAll } from "./show-all";

export function PinnedFiles({ files, render }: { files: UnifiedDocument[]; render: (doc: UnifiedDocument) => React.ReactNode }) {
  const [all, setAll] = useState(false);
  if (files.length === 0) return null;
  const { cards, total } = cappedCards(files, all, { most: PINS_SHOWN });
  return (
    <section>
      <DocumentsSectionLabel label="Pinned" count={files.length} />
      <div className="grid grid-cols-3 gap-[9px] sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] pb-1 pr-1">
        {cards.map((doc) => (
          <Fragment key={doc.key}>{render(doc)}</Fragment>
        ))}
      </div>
      <ShowAll total={total} what="pinned files" onClick={() => setAll(true)} />
    </section>
  );
}
