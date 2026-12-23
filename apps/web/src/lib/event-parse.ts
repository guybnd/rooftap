import { createEventReader, isCalendarFile, readCalendarText, type ReadTicket } from "@homeup/core";
import { api } from "@/lib/api-client";
import { fileUploadInput } from "@/lib/documents";

// Calendar: fill an event from a link, a ticket or a document (core
// event-reader.ts). Here is only what a browser does: reading a chosen file.

export const eventReader = createEventReader(api);

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Reads a ticket: a photo, a PDF or a calendar file. */
export async function readTicketFile(file: File): Promise<ReadTicket> {
  if (isCalendarFile(file.name, file.type)) return { result: readCalendarText(await file.text()), file: null };
  return { result: await eventReader.file(await fileToDataUrl(file), file.type), file: fileUploadInput(file) };
}
