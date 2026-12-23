'use client';

// A home's photos, for both apps: the list with its web addresses, the "which
// room?" step before an upload, and what the full-screen view can change. Each
// app picks the files and turns one into bytes (`read`); this does the rest.

import { useCallback, useEffect, useRef, useState } from 'react';
import { authGateway } from '../../auth/gateway';
import { envRandomUUID, getStoreEnvironment } from '../../data/store-environment';
import { useReadAgain } from '../../data/use-reachable';
import { feel } from '../../feel';
import type { Photo } from '../../types';
import {
  deleteApartmentPhoto,
  listApartmentPhotos,
  setMainApartmentPhoto,
  updateApartmentPhotoRoom,
  uploadApartmentPhoto,
  type UploadBody,
} from './photos';

/** One picked photo, ready to upload. */
export interface PhotoFile {
  body: UploadBody;
  contentType: string;
  /** Without the dot. */
  ext: string;
}

/** The photos room by room, and whether the rooms are worth naming on them. */
export function photosByRoom(photos: readonly Photo[]): { ordered: Photo[]; showRooms: boolean } {
  const rooms = new Map<string, Photo[]>();
  for (const photo of photos) {
    const room = photo.room || 'Untagged';
    const list = rooms.get(room);
    if (list) list.push(photo);
    else rooms.set(room, [photo]);
  }
  const showRooms = rooms.size > 1 || (rooms.size === 1 && !rooms.has('Untagged'));
  return { ordered: showRooms ? [...rooms.values()].flat() : [...photos], showRooms };
}

export function usePhotoGallery<Picked>({
  apartmentId,
  isOnline,
  read,
}: {
  apartmentId: string;
  isOnline: boolean;
  /** Reads (and shrinks) one picked photo. A throw counts as a failed upload. */
  read: (picked: Picked) => Promise<PhotoFile>;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Picked[]>([]);
  const [room, setRoom] = useState('');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const shown = useRef(photos);
  shown.current = photos;

  const reload = useCallback(async () => {
    try {
      const result = await listApartmentPhotos(getStoreEnvironment().supabase, apartmentId);
      setPhotos(result.photos);
      setUrls(result.urls);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [apartmentId]);

  const again = useReadAgain(`home-photos:${apartmentId}`, 'home-photo-links:');
  useEffect(() => {
    void reload();
  }, [reload, again]);

  const cancel = useCallback(() => {
    setPending([]);
    setRoom('');
  }, []);

  const upload = async () => {
    if (!isOnline || uploading || pending.length === 0) return;
    setUploading(true);
    setUploadError(null);
    try {
      const supabase = getStoreEnvironment().supabase;
      const { data } = await authGateway.getUser(supabase);
      if (!data.user) return;
      const first = shown.current.length === 0;
      let failed = 0;
      for (const [i, picked] of pending.entries()) {
        try {
          const { body, contentType, ext } = await read(picked);
          const saved = await uploadApartmentPhoto(supabase, {
            userId: data.user.id,
            apartmentId,
            filename: `${envRandomUUID()}.${ext}`,
            body,
            contentType,
            room,
            isMain: first && i === 0,
          });
          if (!saved) failed++;
        } catch {
          // A photo that can't be read or sent counts below; the rest still go.
          failed++;
        }
      }
      if (failed > 0) setUploadError(`${failed} photo${failed > 1 ? 's' : ''} failed to upload.`);
      else feel('success');
      cancel();
      void reload();
    } finally {
      setUploading(false);
    }
  };

  const { ordered, showRooms } = photosByRoom(photos);

  return {
    photos,
    urls,
    /** The photos could not be read and none are kept here: say so with Try again (`reload`). */
    loadFailed: loadFailed && photos.length === 0,
    reload: () => void reload(),
    /** Room by room; `openIndex` counts in `photos`. */
    ordered,
    showRooms,
    uploading,
    uploadError,
    /** Photos picked, before they have a room. */
    picked: {
      count: pending.length,
      add: (files: Picked[]) => {
        if (files.length > 0) setPending(files);
      },
      room,
      /** Tap a room to take it, tap it again to leave it out. */
      toggleRoom: (next: string) => setRoom((now) => (now === next ? '' : next)),
      title: `Tag ${pending.length} photo${pending.length > 1 ? 's' : ''} with a room`,
      uploadLabel: room ? `Upload as ${room}` : 'Upload untagged',
      cancel,
      upload,
    },
    openIndex,
    show: (photo: Photo) => setOpenIndex(photos.indexOf(photo)),
    close: () => setOpenIndex(null),
    step: (by: -1 | 1) => setOpenIndex((i) => (i === null || !photos[i + by] ? i : i + by)),
    remove: async (photo: Photo) => {
      const before = photos;
      setPhotos((p) => p.filter((x) => x.id !== photo.id));
      if (await deleteApartmentPhoto(getStoreEnvironment().supabase, photo)) {
        // A read that crossed the delete may have put it back.
        setPhotos((p) => p.filter((x) => x.id !== photo.id));
        feel('tick');
        setOpenIndex(null);
      } else setPhotos(before);
    },
    setMain: async (photo: Photo) => {
      const main = photos.find((p) => p.is_main);
      if (await setMainApartmentPhoto(getStoreEnvironment().supabase, apartmentId, photo, main)) feel('tick');
      void reload();
    },
    setRoomOf: async (photo: Photo, next: string) => {
      await updateApartmentPhotoRoom(getStoreEnvironment().supabase, photo.id, next);
      void reload();
    },
  };
}
