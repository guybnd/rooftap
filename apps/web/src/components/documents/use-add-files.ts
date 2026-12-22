"use client";

// Adds files picked or dropped in the browser to Documents: the web side of
// core addNewFiles, shared by the + button's Doc shortcut and a drop anywhere
// in the app (HOUP-1064). A file that can't be added is named in a toast; the
// rest are still saved.
import { useCallback } from "react";
import { toast } from "@/lib/toast";
import { addNewFiles, DOCUMENT_MAX_LABEL, type Document } from "@homeup/core";
import { api } from "@/lib/api-client";
import { fileUploadInput, validateDocumentFile } from "@/lib/documents";
import { createClient } from "@/lib/supabase/client";

export function useAddFiles(groupId: string | null) {
  return useCallback(
    async (files: File[], folderId: string | null = null): Promise<Document[]> => {
      const valid = files.filter((f) => !validateDocumentFile(f));
      if (!groupId || files.length === 0) return [];
      const skipped = files.length - valid.length;
      if (skipped) toast.error(`${skipped === 1 && files.length === 1 ? "That file" : `${skipped} of ${files.length} files`} can't be added (images or PDF, max ${DOCUMENT_MAX_LABEL}).`);
      if (valid.length === 0) return [];
      const { added, failed } = await addNewFiles({ api, supabase: createClient(), groupId, files: valid.map(fileUploadInput), folderId });
      for (const f of failed) toast.error(`${f.filename}: ${f.error}`);
      return added;
    },
    [groupId]
  );
}
