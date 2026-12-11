// Phone device gateway (HOUP-869). The app reaches the device's storage, pickers,
// files and share sheet only through lib/device/, so a swap changes these files
// and nothing else (platform-gateway.test.ts).
import * as FileSystem from 'expo-file-system/legacy';

export { FileSystem };
