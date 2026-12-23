"use client";

import { useEffect, useRef, type ChangeEvent, type TouchEvent as ReactTouchEvent } from "react";
import { Camera, ImagePlus, Trash2, X, ChevronLeft, ChevronRight, Loader2, Star, AlertCircle } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { FullScreenLayer } from "@/components/ui/full-screen-layer";
import { useDataCache } from "@/lib/data-cache";
import { LoadFailed } from '@/components/load-failed';
import { OfflineNote } from "@/components/ui/offline-note";
import { cn } from "@/lib/utils";
import imageCompression from "browser-image-compression";
import { ROOM_OPTIONS, usePhotoGallery, type Photo, type PhotoFile, type PhotoGalleryProps } from '@homeup/core';

const COMPRESSION_OPTIONS = {
  maxSizeMB: 1,
  maxWidthOrHeight: 1920,
  useWebWorker: true,
};

/** A picked photo, shrunk for the upload. */
async function readPhoto(file: File): Promise<PhotoFile> {
  const small = await imageCompression(file, COMPRESSION_OPTIONS);
  return { body: small, contentType: small.type, ext: file.name.split(".").pop() || "jpg" };
}

export function PhotoGallery({ apartmentId }: PhotoGalleryProps) {
  const { isOnline } = useDataCache();
  const gallery = usePhotoGallery<File>({ apartmentId, isOnline, read: readPhoto });
  const { photos, urls, ordered, showRooms, uploading, uploadError, picked, openIndex } = gallery;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    picked.add(Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/")));
    // Emptied, so picking the same photo again still counts as a change.
    e.target.value = "";
  };

  // Hearth v2 pass: Title-step heading with a muted count; one grid ordered by
  // room with the room as a caption on the photo (rooms no longer stack one
  // header per photo); the main-photo mark and captions are neutral scrims.
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-base font-semibold">
          <Camera className="h-4 w-4 text-muted-foreground" />
          Photos
          {photos.length > 0 && (
            <span className="font-sans text-sm font-normal tabular-nums text-muted-foreground">
              {photos.length}
            </span>
          )}
        </h2>
        <div className="flex items-center gap-2">
          <OfflineNote about="control" />
          <Button
            variant="outline"
            className="h-9 min-w-9 rounded-lg px-2.5"
            onClick={() => cameraInputRef.current?.click()}
            disabled={uploading || !isOnline}
            aria-label="Take a photo"
          >
            <Camera className="h-4 w-4 text-muted-foreground" />
            <span className="ml-1.5 hidden sm:inline">Camera</span>
          </Button>
          <Button
            variant="outline"
            className="h-9 min-w-9 rounded-lg px-2.5"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || !isOnline}
            aria-label="Upload photos"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : (
              <ImagePlus className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="ml-1.5 hidden sm:inline">{uploading ? "Uploading" : "Upload"}</span>
          </Button>
        </div>
      </div>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={pick}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={pick}
      />

      {picked.count > 0 && (
        <div className="mb-4 rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--card-shadow)]">
          <p className="mb-3 text-sm font-medium">
            {picked.title}
          </p>
          <div className="mb-3 flex flex-wrap gap-2">
            {ROOM_OPTIONS.map((room) => (
              <button
                key={room}
                onClick={() => picked.toggleRoom(room)}
                aria-pressed={picked.room === room}
                className={cn(
                  "h-9 rounded-lg px-3 text-xs font-medium transition-colors",
                  picked.room === room
                    ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/40"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted"
                )}
              >
                {room}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button className="h-10 rounded-xl px-3.5" onClick={() => void picked.upload()} disabled={uploading}>
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : null}
              {picked.uploadLabel}
            </Button>
            <Button
              variant="ghost"
              className="h-10 rounded-xl px-3.5"
              onClick={picked.cancel}
              disabled={uploading}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {uploadError && (
        <p className="mb-3 flex items-center gap-1.5 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {uploadError}
        </p>
      )}

      {gallery.loadFailed && picked.count === 0 ? (
        <LoadFailed message="Couldn't load photos" onRetry={gallery.reload} />
      ) : photos.length === 0 && picked.count === 0 ? (
        <button
          type="button"
          disabled={!isOnline}
          className={cn(
            "flex w-full flex-col items-center rounded-3xl border border-border/60 bg-card px-6 py-8 text-center shadow-[var(--card-shadow)] transition-colors",
            isOnline ? "hover:border-primary/30" : "cursor-not-allowed opacity-60"
          )}
          onClick={() => isOnline && cameraInputRef.current?.click()}
        >
          <span className="mb-3 rounded-2xl bg-muted/60 p-4">
            <Camera className="h-6 w-6 text-muted-foreground" />
          </span>
          <span className="text-sm font-medium">No photos yet</span>
          {isOnline ? (
            <span className="mt-0.5 text-xs text-muted-foreground">Tap to take the first one</span>
          ) : (
            <OfflineNote about="control" className="mt-1.5 justify-center" />
          )}
        </button>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {ordered.map((photo) => {
            return (
              <button
                key={photo.id}
                onClick={() => gallery.show(photo)}
                className="group relative aspect-square overflow-hidden rounded-2xl bg-muted"
                aria-label={photo.room ? `${photo.room} photo` : "Apartment photo"}
              >
                {urls[photo.id] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={urls[photo.id]}
                    alt={photo.room || "Apartment photo"}
                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  />
                )}
                {photo.is_main && (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 p-1 text-white backdrop-blur-sm" aria-label="Main photo">
                    <Star className="h-3 w-3 fill-current" />
                  </span>
                )}
                {showRooms && (
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/65 to-transparent px-2 pb-1.5 pt-5 text-left text-xs font-medium text-white">
                    {photo.room || "Untagged"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {openIndex !== null && photos[openIndex] && (
        <Lightbox
          photos={photos}
          photoUrls={urls}
          currentIndex={openIndex}
          onClose={gallery.close}
          onNavigate={gallery.step}
          onSetMain={gallery.setMain}
          onUpdateRoom={gallery.setRoomOf}
          onDelete={gallery.remove}
        />
      )}
    </div>
  );
}

interface LightboxProps {
  photos: Photo[];
  photoUrls: Record<string, string>;
  currentIndex: number;
  onClose: () => void;
  onNavigate: (direction: -1 | 1) => void;
  onSetMain: (photo: Photo) => void;
  onUpdateRoom: (photo: Photo, room: string) => void;
  onDelete: (photo: Photo) => void;
}

function Lightbox({ photos, photoUrls, currentIndex, onClose, onNavigate, onSetMain, onUpdateRoom, onDelete }: LightboxProps) {
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && currentIndex > 0) onNavigate(-1);
      else if (e.key === "ArrowRight" && currentIndex < photos.length - 1) onNavigate(1);
    };
    document.addEventListener("keydown", handleKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = "";
    };
  }, [onClose, onNavigate, currentIndex, photos.length]);

  useEffect(() => {
    containerRef.current?.focus();
  }, []);

  const handleTouchStart = (e: ReactTouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: ReactTouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(deltaX) < 50 || Math.abs(deltaY) > Math.abs(deltaX)) return;

    if (deltaX > 0 && currentIndex > 0) onNavigate(-1);
    else if (deltaX < 0 && currentIndex < photos.length - 1) onNavigate(1);
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  const photo = photos[currentIndex];

  return (
    <FullScreenLayer
      ref={containerRef}
      className="bg-black/95 flex flex-col items-center justify-center"
      onClick={handleBackdropClick}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      tabIndex={-1}
      role="dialog"
      aria-label={`Photo ${currentIndex + 1} of ${photos.length}`}
      aria-modal="true"
    >
      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-3 right-3 z-10 h-11 w-11 rounded-full bg-white/10 text-white flex items-center justify-center active:bg-white/20 transition-colors"
        aria-label="Close lightbox"
      >
        <X className="h-6 w-6" />
      </button>

      {/* Navigation buttons */}
      {currentIndex > 0 && (
        <button
          onClick={() => onNavigate(-1)}
          className="absolute left-2 top-1/2 -translate-y-1/2 z-10 h-11 w-11 rounded-full bg-white/10 text-white flex items-center justify-center active:bg-white/20 transition-colors"
          aria-label="Previous photo"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}

      {currentIndex < photos.length - 1 && (
        <button
          onClick={() => onNavigate(1)}
          className="absolute right-2 top-1/2 -translate-y-1/2 z-10 h-11 w-11 rounded-full bg-white/10 text-white flex items-center justify-center active:bg-white/20 transition-colors"
          aria-label="Next photo"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      )}

      {/* Image */}
      <div className="max-w-[92vw] max-h-[70vh] sm:max-h-[78vh] relative flex items-center justify-center">
        {photoUrls[photo.id] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrls[photo.id]}
            alt={photo.room || "Apartment photo"}
            className="max-w-full max-h-[70vh] sm:max-h-[78vh] object-contain select-none"
            draggable={false}
          />
        )}
      </div>

      {/* Bottom toolbar */}
      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent pt-10 pb-6 px-4">
        <div className="flex items-center justify-center gap-4 flex-wrap max-w-md mx-auto">
          {photo.room && (
            <span className="text-white/80 text-xs bg-white/10 px-2.5 py-1 rounded-full">
              {photo.room}
            </span>
          )}
          <span className="text-white/80 text-sm font-medium tabular-nums">
            {currentIndex + 1} / {photos.length}
          </span>
          <button
            onClick={() => onSetMain(photo)}
            className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
              photo.is_main
                ? "bg-white/20 text-white"
                : "bg-white/10 text-white/70 active:text-white"
            }`}
            aria-label={photo.is_main ? "Main photo" : "Set as main photo"}
          >
            <Star className={`h-5 w-5 ${photo.is_main ? "fill-current" : ""}`} />
          </button>
          <select
            value={photo.room || ""}
            onChange={(e) => onUpdateRoom(photo, e.target.value)}
            className="text-sm bg-white/10 text-white/80 border-0 rounded-lg px-3 py-2 outline-none min-h-[40px]"
          >
            <option value="">No room</option>
            {ROOM_OPTIONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <button
            onClick={() => onDelete(photo)}
            className="h-10 w-10 rounded-full bg-white/10 text-white/70 flex items-center justify-center active:bg-destructive/20 active:text-destructive transition-colors"
            aria-label="Delete photo"
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>
      </div>
    </FullScreenLayer>
  );
}
