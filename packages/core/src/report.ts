// Errors gateway (HOUP-867). Every place that hits an error it can't fix
// reports it here, never with console.error. Today the report goes to the
// console (the server's log on Vercel or a self-hosted box, the device log on
// a phone). An app can set its own sink once at start, for example to send
// handled errors to the crash inbox, and every report then goes there without
// touching the places that report.
//
// reportError takes the same arguments as console.error, so a call site reads
// the same: reportError('Saving the list failed:', err).

export type ErrorSink = (where: string, details: unknown[]) => void;

const consoleSink: ErrorSink = (where, details) => {
  // eslint-disable-next-line no-console
  console.error(where, ...details);
};

let sink: ErrorSink = consoleSink;

/** Sends every later report to `next`; pass null to go back to the console. */
export function setErrorSink(next: ErrorSink | null): void {
  sink = next ?? consoleSink;
}

/** Reports an error the code caught and could not fix. Never throws. */
export function reportError(where: string, ...details: unknown[]): void {
  try {
    sink(where, details);
  } catch {
    // A broken sink must not break the code that reported.
    try {
      consoleSink(where, details);
    } catch {
      // Nothing left to report to.
    }
  }
}
