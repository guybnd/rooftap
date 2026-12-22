// HOUP-1057 (pick "where", A): adding a doc on the phone. The Doc shortcut
// under the Rooftap button, Documents' Add, a cost's Attach and the Android
// share sheet all open this one sheet: Upload a file, Choose photo, or Scan or
// take a photo. Whatever comes in is saved at once with no questions (core
// addNewFiles): Rooftap names and files it, the Filed card on Documents shows
// what it did, and the server reads it next. A share opens straight to the
// upload, with no picker. (It replaced the old "What is this?" category and
// details steps, FLUX-104 / HOUP-83 / HOUP-265.)
//
// Upload body: a local file:// copy goes by uri so R2 uploads stream from
// disk; anything else (a shared content:// uri) is read through base64, the
// documented Supabase + Expo pattern.
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ImagePicker } from '@/lib/device/image-picker';
import { DocumentPicker } from '@/lib/device/document-picker';
import { FileSystem } from '@/lib/device/files';
import { decode } from 'base64-arraybuffer';
import { Camera, File as FileIcon, Image as ImageIcon } from '@homeup/ui/src/icons';
import { Text, BottomSheet, ListGroup, ListItem, ListItemLeading, ListItemTitle, haptics, toast, withSheetPresence } from '@homeup/ui';
import { addNewFiles, validateDocumentMeta, type Document, type DocumentUploadInput } from '@homeup/core';
import { api } from '@/lib/api-client';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { useOpenRoute } from '@/lib/tab-routes';

// HOUP-226: exported so the grocery session panel's receipt affordance
// (apps/mobile/src/app/(tabs)/groceries/index.tsx) can reuse the same
// camera/library/file pickers instead of a second implementation.
export interface PickedFile {
  uri: string;
  filename: string;
  mimeType: string | null;
  sizeBytes: number;
}

export type PickResult = { files: PickedFile[]; permissionDenied: boolean };

export async function pickFromCamera(): Promise<PickResult> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return { files: [], permissionDenied: true };
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (result.canceled || !result.assets?.[0]) return { files: [], permissionDenied: false };
  const asset = result.assets[0];
  return {
    files: [{
      uri: asset.uri,
      filename: asset.fileName ?? `photo-${Date.now()}.jpg`,
      mimeType: asset.mimeType ?? 'image/jpeg',
      sizeBytes: asset.fileSize ?? 0,
    }],
    permissionDenied: false,
  };
}

export async function pickFromLibrary(): Promise<PickResult> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { files: [], permissionDenied: true };
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: true });
  if (result.canceled || !result.assets?.length) return { files: [], permissionDenied: false };
  return {
    files: result.assets.map((asset) => ({
      uri: asset.uri,
      filename: asset.fileName ?? `photo-${Date.now()}.jpg`,
      mimeType: asset.mimeType ?? 'image/jpeg',
      sizeBytes: asset.fileSize ?? 0,
    })),
    permissionDenied: false,
  };
}

export async function pickFromFiles(): Promise<PickResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled || !result.assets?.length) return { files: [], permissionDenied: false };
  return {
    files: result.assets.map((asset) => ({
      uri: asset.uri,
      filename: asset.name,
      mimeType: asset.mimeType ?? null,
      sizeBytes: asset.size ?? 0,
    })),
    permissionDenied: false,
  };
}

async function readFileBody(uri: string): Promise<ArrayBuffer> {
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  return decode(base64);
}

/**
 * Upload payload for the documents store. A local file:// copy (the pickers'
 * cache copies) goes by uri so R2 uploads stream from disk and big files never
 * sit in JS memory (.docs/r2-storage.md). Anything else, such as a shared
 * content:// uri, is read into memory as before.
 */
async function documentInput(uri: string, filename: string, mimeType: string | null): Promise<DocumentUploadInput> {
  if (uri.startsWith('file://')) {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && typeof info.size === 'number' && info.size > 0) {
      return { uri, filename, mimeType, sizeBytes: info.size };
    }
  }
  const body = await readFileBody(uri);
  return { body, filename, mimeType, sizeBytes: body.byteLength };
}

/** HOUP-265: files already picked up by <ShareIntentHandler/> from the Android share sheet. */
export interface CaptureFlowInitialShare {
  files: { uri: string; filename: string; mimeType: string | null }[];
}

interface CaptureFlowProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  /** The files, once they are all saved (a cost links them to its line). */
  onAdded?: (docs: Document[]) => void;
  /** A share: saved at once, with no picker. */
  initialShare?: CaptureFlowInitialShare;
  /** Stay on this screen afterwards (a cost's Attach) instead of opening Documents, where the Filed card is. */
  stayHere?: boolean;
  /** The folder the person is in; none files each one where the guesser says. */
  folderId?: string | null;
  /** Added from My files: only the person who adds it sees it (HOUP-851). */
  justMe?: boolean;
}

function CaptureFlowView({ open, onClose, groupId, onAdded, initialShare, stayHere = false, folderId = null, justMe = false }: CaptureFlowProps) {
  const openRoute = useOpenRoute();
  const [error, setError] = React.useState<string | null>(null);
  // A share starts busy, so the picker never flashes before it is saved.
  const [busy, setBusy] = React.useState<string | null>(initialShare?.files.length ? 'Adding…' : null);
  // A run is dropped once the sheet closes, however it closes, so a slow upload never moves the person later.
  const run = React.useRef(0);
  const uploading = React.useRef(0);
  React.useEffect(() => {
    // Opened again before the close finished: start on the picker, not the last run's spinner.
    if (open && !initialShare) {
      setBusy(null);
      setError(null);
    }
    return () => {
      run.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const add = async (files: { uri: string; filename: string; mimeType: string | null; sizeBytes?: number }[]) => {
    const problems: string[] = [];
    const valid = files.filter((f) => {
      const problem = validateDocumentMeta({ mimeType: f.mimeType, sizeBytes: f.sizeBytes ?? 0 });
      if (problem) problems.push(`${f.filename}: ${problem}`);
      return !problem;
    });
    if (valid.length === 0) {
      // An earlier share still uploads and closes the sheet when it is done, so say it in a toast.
      if (uploading.current) {
        for (const p of problems) toast.error(p);
        return;
      }
      // The sheet stays open on its three ways in, with the reason above them.
      setBusy(null);
      setError(problems.join('\n'));
      return;
    }
    setError(null);
    setBusy(valid.length === 1 ? 'Adding the file…' : `Adding ${valid.length} files…`);
    const mine = ++run.current;
    uploading.current += 1;
    const inputs: DocumentUploadInput[] = [];
    for (const f of valid) {
      try {
        inputs.push(await documentInput(f.uri, f.filename, f.mimeType));
      } catch {
        problems.push(`${f.filename}: could not read the file`);
      }
    }
    const { added, failed } = await addNewFiles({ api, supabase: getCurrentSupabaseClient(), groupId, files: inputs, folderId, justMe });
    uploading.current -= 1;
    for (const f of failed) problems.push(`${f.filename}: ${f.error}`);
    const closed = mine !== run.current;
    if (added.length) {
      onAdded?.(added);
      haptics.success();
      toast.success(added.length === 1 ? 'Added to Documents' : `Added ${added.length} files to Documents`);
    }
    if (added.length || closed) for (const p of problems) toast.error(p);
    if (closed) return;
    if (added.length === 0) {
      setBusy(null);
      setError(problems.join('\n'));
      return;
    }
    // The spinner stays while the sheet slides away, so the picker never flashes.
    onClose();
    if (!stayHere) openRoute('/documents');
  };

  // A share is saved as soon as the sheet opens; a second share while the first uploads is saved too.
  const shared = React.useRef<CaptureFlowInitialShare | null>(null);
  React.useEffect(() => {
    if (!open || !initialShare || initialShare.files.length === 0 || shared.current === initialShare) return;
    shared.current = initialShare;
    void add(initialShare.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialShare]);

  const runPicker = async (source: 'camera' | 'library' | 'files') => {
    setError(null);
    const result = await (source === 'camera' ? pickFromCamera() : source === 'library' ? pickFromLibrary() : pickFromFiles());
    if (result.files.length === 0) {
      if (result.permissionDenied) {
        setError(source === 'camera' ? 'Camera access is needed to take a photo.' : 'Photo library access is needed to choose a photo.');
      }
      return;
    }
    await add(result.files);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      className="max-h-[88%]"
    >
      {busy ? (
        <View className="items-center justify-center gap-3 px-4 py-14">
          <ActivityIndicator />
          <Text className="text-body text-muted-foreground">{busy}</Text>
        </View>
      ) : (
        <View className="gap-4 px-4 pb-2 pt-1">
          <Text className="font-heading text-title font-medium text-foreground">Add a doc</Text>
          <Text className="text-caption text-muted-foreground">Rooftap names it and files it. Fix anything after, on Documents.</Text>
          {error && <Text className="text-caption text-destructive">{error}</Text>}
          <ListGroup>
            <ListItem onPress={() => void runPicker('files')}>
              <ListItemLeading>
                <FileIcon size={18} className="text-foreground" />
              </ListItemLeading>
              <ListItemTitle>Upload a file</ListItemTitle>
            </ListItem>
            <ListItem onPress={() => void runPicker('library')}>
              <ListItemLeading>
                <ImageIcon size={18} className="text-foreground" />
              </ListItemLeading>
              <ListItemTitle>Choose photo</ListItemTitle>
            </ListItem>
            <ListItem onPress={() => void runPicker('camera')}>
              <ListItemLeading>
                <Camera size={18} className="text-foreground" />
              </ListItemLeading>
              <ListItemTitle>Scan or take a photo</ListItemTitle>
            </ListItem>
          </ListGroup>
        </View>
      )}
    </BottomSheet>
  );
}

/** Mounts only while open (ui withSheetPresence), so a closed sheet costs its screen nothing (HOUP-968). */
export const CaptureFlow = withSheetPresence(CaptureFlowView);
