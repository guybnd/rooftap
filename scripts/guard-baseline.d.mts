export type CountInput = Map<string, number | unknown> | Record<string, unknown> | Iterable<string>;

export interface BaselineEntry {
  key: string;
  count: number;
  baseline: number;
}

export interface BaselineResult {
  over: BaselineEntry[];
  stale: BaselineEntry[];
}

export function toCounts(input: CountInput | null | undefined): Map<string, number>;

export function compareBaseline(counts: CountInput, baseline: CountInput): BaselineResult;

export function checkBaseline(options: {
  name: string;
  counts: CountInput;
  baseline: CountInput;
  fix?: string | ((over: BaselineEntry[]) => string);
  warn?: (message: string) => void;
}): BaselineResult;
