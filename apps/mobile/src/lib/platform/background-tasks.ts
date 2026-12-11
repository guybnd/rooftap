// Phone platform gateway (HOUP-869). The app reaches the platform's own services
// (updates, push, app info, links) only through lib/platform/, so moving off a
// provider changes these files and nothing else (platform-gateway.test.ts).
import * as TaskManager from 'expo-task-manager';

export { TaskManager };
