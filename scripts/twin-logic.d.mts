export function logicStatements(file: string, source: string): string[];

export interface TwinLogicFile {
  /** The web file, from the repo root. */
  file: string;
  /** The phone file with most of the same statements. */
  twin: string;
  statements: string[];
  chars: number;
}

export function twinLogic(root?: string): TwinLogicFile[];
