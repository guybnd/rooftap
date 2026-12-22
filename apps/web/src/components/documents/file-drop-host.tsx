"use client";

// Drop a file anywhere in the web app and it is added to Documents
// (HOUP-1064, pick "where", A of the add-a-file page). Mounted once in the app
// shell. The file is saved at once, with no questions, and Documents opens
// with the Filed card on it. A page that wants the files itself (Documents,
// for its open folder) says so with useFileDropTarget; a field that already
// takes a drop (the Assistant's photos) handles the event first and is left
// alone. A file dropped anywhere else never makes the browser leave the app.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Upload } from "@/components/ui/icons";
import { useModules } from "@homeup/core";
import { useDataCache } from "@/lib/data-cache";
import { validateDocumentFile } from "@/lib/documents";
import { toast } from "@/lib/toast";
import { useAddFiles } from "./use-add-files";

interface FileDropTarget {
  /** Where the files go, as the drop message names it: "Documents", "Insurance". */
  name: string;
  onFiles: (files: File[]) => void;
}

let target: FileDropTarget | null = null;
const listeners = new Set<() => void>();
const setTarget = (next: FileDropTarget | null) => {
  target = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** While this page shows, dropped files go to it, not to the top of Documents. */
export function useFileDropTarget(name: string, onFiles: (files: File[]) => void) {
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    const mine: FileDropTarget = { name, onFiles: (files) => latest.current(files) };
    setTarget(mine);
    return () => {
      if (target === mine) setTarget(null);
    };
  }, [name]);
}

const NOT_TYPED = new Set(["checkbox", "radio", "file", "hidden", "range", "color", "search", "button", "submit"]);

/** Going to Documents would lose what the person has open: a sheet, a dialog, a chat, a running recipe, or words typed in a field. */
const isMidTask = (pathname: string | null) =>
  !!document.querySelector('[role="dialog"], [role="alertdialog"]') ||
  /^\/assistant(\/|$)|^\/recipes\/cook\/|\/(new|edit|bulk)$/.test(pathname ?? "") ||
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((el) => !NOT_TYPED.has(el.type) && el.value.trim() !== "");

export function FileDropHost() {
  const { group, isOnline } = useDataCache();
  const { enabled } = useModules();
  const pathname = usePathname();
  const router = useRouter();
  const addFiles = useAddFiles(group?.id ?? null);
  const page = useSyncExternalStore(subscribe, () => target, () => null);
  const [over, setOver] = useState(false);
  const hasDocuments = !!group && enabled.has("documents");
  const canAdd = hasDocuments && isOnline;

  useEffect(() => {
    // A picture dragged from the app's own page also carries "Files" in Chrome.
    // Only a drag that starts in the page fires dragstart, so those are left alone.
    let own = false;
    const onStart = () => void (own = true);
    const onEnd = () => {
      own = false;
      setOver(false);
    };
    const hasFiles = (e: DragEvent) => !own && !!e.dataTransfer?.types.includes("Files");
    // A field that takes the drop itself has already said so; a file input does it natively.
    const taken = (e: DragEvent) => e.defaultPrevented || (e.target instanceof HTMLInputElement && e.target.type === "file");

    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      if (taken(e)) return setOver(false);
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = hasDocuments ? "copy" : "none";
      setOver(hasDocuments);
    };
    // Leaving the window has no element to go to; between two elements it has.
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false);
    };
    const add = async (files: File[]) => {
      if (page) return page.onFiles(files);
      const wanted = files.filter((f) => !validateDocumentFile(f)).length;
      const stay = isMidTask(pathname);
      if (wanted && !stay) router.push("/documents");
      const busy = wanted ? toast.loading(wanted === 1 ? "Adding the file…" : `Adding ${wanted} files…`) : null;
      const added = await addFiles(files).finally(() => busy !== null && toast.dismiss(busy));
      if (stay && added.length) {
        toast.success(added.length === 1 ? "Added to Documents" : `Added ${added.length} files to Documents`, { action: { label: "View", onClick: () => router.push("/documents") } });
      }
    };
    const onDrop = (e: DragEvent) => {
      const mine = hasFiles(e) && !taken(e);
      onEnd();
      if (!mine) return;
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length === 0) return;
      if (canAdd) void add(files);
      else if (hasDocuments) toast.error("Connect to the internet to add a file.");
    };
    window.addEventListener("dragstart", onStart, true);
    window.addEventListener("dragend", onEnd, true);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragstart", onStart, true);
      window.removeEventListener("dragend", onEnd, true);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [canAdd, hasDocuments, page, pathname, router, addFiles]);

  // An embedded page (a PDF preview) would swallow the drag, and leave this message up.
  useEffect(() => {
    if (!over) return;
    document.documentElement.dataset.fileOver = "";
    return () => void delete document.documentElement.dataset.fileOver;
  }, [over]);

  if (!over) return null;
  // On the body: inside the shell the top bar would cover it.
  return createPortal(
    <div data-slot="file-drop" className="pointer-events-none fixed inset-3 z-[60] flex items-center justify-center rounded-3xl border-2 border-dashed border-primary/60 bg-background/85 backdrop-blur-sm">
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Upload className="h-4 w-4 text-primary" />
        {canAdd ? `Drop to add to ${page?.name ?? "Documents"}` : "Connect to the internet to add a file"}
      </p>
    </div>,
    document.body
  );
}
