declare module 'expo-sqlite/kv-store' {
  export class SQLiteStorage {
    constructor(databaseName: string);
    getItemSync(key: string): string | null;
    setItemSync(key: string, value: string): void;
    removeItemSync(key: string): boolean;
    /** Runs on a native thread, off the JS thread. */
    setItemAsync(key: string, value: string): Promise<void>;
    removeItemAsync(key: string): Promise<boolean>;
  }
}
