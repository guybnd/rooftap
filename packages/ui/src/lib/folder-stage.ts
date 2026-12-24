// What the parts of a file's way into a folder share on the phone (HOUP-1129,
// HOUP-1130): the page's rows and folder cards, the layer that draws the
// carried cards and the dock over the whole app, and the tab bar that makes
// room. Core's folder stage, with each number in a shared value the UI thread
// writes, and core's small store for what React has to know.
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import { createFolderDragStore, makeFolderStage, type DragBox, type CarriedFolderFace, type FileFace, type FolderStage as CoreStage } from '@homeup/core';

/** A file or a folder as its card and its sheet of paper show it. */
export type CarriedFile = {
  /** Its row or card in the window, or null while it is off the screen. */
  box: DragBox | null;
} & (FileFace | CarriedFolderFace);

export type FolderStage = { [K in keyof CoreStage]: SharedValue<CoreStage[K]['value']> };
let made: FolderStage | null = null;
/** The one stage, made the first time something needs it. */
export function folderStage(): FolderStage {
  return (made ??= makeFolderStage(makeMutable) as FolderStage);
}

export const folderStore = createFolderDragStore<CarriedFile>();
