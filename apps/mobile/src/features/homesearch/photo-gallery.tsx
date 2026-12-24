// HOUP-78: native port of apps/web/src/components/photo-gallery.tsx. Camera/
// library picking uses expo-image-picker (works on Expo-web too, so this one
// file needs no .web.tsx split) in place of web's hidden <input type="file">
// pair; the same Supabase storage("apartment-photos")/table("photos") upload
// shape is mirrored via a base64-read -> ArrayBuffer decode (the same robust
// upload path already used by apps/mobile/src/components/documents/
// capture-flow.tsx) instead of a raw fetch-to-Blob, which is historically
// flaky on RN. Client-side compression (`browser-image-compression`) is a
// DOM-only library and is deliberately dropped — the picker's own `quality`
// option is used instead, and RN-picked images are already reasonably
// sized. The full-screen lightbox uses RN `Modal` + a swipeable, paging
// `FlatList` instead of `document`-level keydown listeners (web-only) for
// prev/next navigation; Android hardware-back closes it via
// `onRequestClose`. Web's native <select> for room re-tagging inside the
// lightbox becomes a horizontally scrollable row of tap-to-toggle chips
// (same chip idiom as the pre-upload room picker below) — there is no RN
// equivalent of <select>. Busy/uploading state renders via `ActivityIndicator`
// rather than a spinning Loader2 icon, matching the idiom already used by
// apps/mobile/src/components/documents/capture-flow.tsx (NativeWind has no
// direct `animate-spin` equivalent in this codebase).
//
// Hearth v2 pass (mirrors web): Title-step heading with a muted count, icon
// buttons at 36px, one grid ordered by room with the room as a caption on
// the photo (no header per room), neutral main-photo mark, plain destructive
// error text (never a filled block), and a neutral empty card.
import * as React from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { ImagePicker } from '@/lib/device/image-picker';
import { FileSystem } from '@/lib/device/files';
import { decode } from 'base64-arraybuffer';
import { AlertCircle, Camera, ChevronLeft, ChevronRight, ImagePlus, Star, Trash2, X } from '@homeup/ui/src/icons';
import { Button, cn, LoadFailed, OfflineNote } from '@homeup/ui';
import { ROOM_OPTIONS, usePhotoGallery, type Photo, type PhotoFile, type PhotoGalleryProps } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';

function extensionFor(asset: ImagePicker.ImagePickerAsset): string {
  const fromName = asset.fileName?.split('.').pop();
  if (fromName && fromName.length <= 5) return fromName.toLowerCase();
  const sub = asset.mimeType?.split('/')[1];
  if (sub) return sub === 'jpeg' ? 'jpg' : sub.toLowerCase();
  return 'jpg';
}

/** A picked photo's bytes, read through base64: a fetch to a Blob is flaky on the phone. */
async function readPhoto(asset: ImagePicker.ImagePickerAsset): Promise<PhotoFile> {
  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  const ext = extensionFor(asset);
  return { body: decode(base64), contentType: asset.mimeType ?? `image/${ext}`, ext };
}

export function PhotoGallery({ apartmentId }: PhotoGalleryProps) {
  const { isOnline } = useDataCache();
  const gallery = usePhotoGallery<ImagePicker.ImagePickerAsset>({ apartmentId, isOnline, read: readPhoto });
  const { photos, urls, ordered, showRooms, uploading, uploadError, picked, openIndex } = gallery;
  const [pickError, setPickError] = React.useState<string | null>(null);

  const pickFromCamera = async () => {
    setPickError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setPickError('Camera access is needed to take a photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!result.canceled) picked.add(result.assets ?? []);
  };

  const pickFromLibrary = async () => {
    setPickError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setPickError('Photo library access is needed to choose photos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: true });
    if (!result.canceled) picked.add(result.assets ?? []);
  };

  const renderThumb = (photo: Photo) => {
    return (
      <Pressable
        key={photo.id}
        onPress={() => gallery.show(photo)}
        accessibilityRole="imagebutton"
        accessibilityLabel={photo.room ? `${photo.room} photo` : 'Apartment photo'}
        className="relative aspect-square w-[31.5%] overflow-hidden rounded-2xl bg-muted"
      >
        {urls[photo.id] && (
          <Image
            source={{ uri: urls[photo.id] }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            accessibilityLabel={photo.room || 'Apartment photo'}
          />
        )}
        {photo.is_main && (
          <View className="absolute left-1.5 top-1.5 rounded-full bg-black/55 p-1">
            <Star size={12} className="fill-current text-white" />
          </View>
        )}
        {showRooms && (
          <View className="absolute inset-x-0 bottom-0 bg-black/50 px-2 py-1">
            <Text numberOfLines={1} className="text-xs font-medium text-white">
              {photo.room || 'Untagged'}
            </Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <View>
      <View className="mb-3 flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Camera size={16} className="text-muted-foreground" />
          <Text className="text-title text-foreground">Photos</Text>
          {photos.length > 0 && (
            <Text className="text-sm text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
              {photos.length}
            </Text>
          )}
        </View>
        <View className="flex-row items-center gap-2">
          <Button
            size="icon-lg"
            variant="outline"
            onPress={() => void pickFromCamera()}
            disabled={uploading || !isOnline}
            accessibilityLabel="Take a photo"
          >
            <Camera size={16} className="text-muted-foreground" />
          </Button>
          <Button
            size="icon-lg"
            variant="outline"
            onPress={() => void pickFromLibrary()}
            disabled={uploading || !isOnline}
            accessibilityLabel={uploading ? 'Uploading' : 'Upload photos'}
          >
            {uploading ? <ActivityIndicator size="small" /> : <ImagePlus size={16} className="text-muted-foreground" />}
          </Button>
        </View>
      </View>

      <OfflineNote about="control" className="mb-3" />

      {pickError && (
        <View className="mb-3 flex-row items-center gap-1.5">
          <AlertCircle size={14} className="shrink-0 text-destructive" />
          <Text className="flex-1 text-sm text-destructive">{pickError}</Text>
        </View>
      )}

      {picked.count > 0 && (
        <View className="mb-4 rounded-3xl border border-border/60 bg-card p-4">
          <Text className="mb-3 text-body font-medium text-foreground">
            {picked.title}
          </Text>
          <View className="mb-3 flex-row flex-wrap gap-2">
            {ROOM_OPTIONS.map((room) => (
              <Pressable
                key={room}
                onPress={() => picked.toggleRoom(room)}
                accessibilityRole="button"
                accessibilityState={{ selected: picked.room === room }}
                className={cn(
                  'h-9 justify-center rounded-lg border px-3',
                  picked.room === room ? 'border-primary/40 bg-primary/10' : 'border-transparent bg-muted/50'
                )}
              >
                <Text
                  className={cn(
                    'text-xs font-medium',
                    picked.room === room ? 'text-primary' : 'text-muted-foreground'
                  )}
                >
                  {room}
                </Text>
              </Pressable>
            ))}
          </View>
          <View className="flex-row gap-2">
            <Button size="sm" onPress={() => void picked.upload()} disabled={uploading}>
              {uploading && <ActivityIndicator size="small" color="white" />}
              <Text className="text-sm font-medium text-primary-foreground">
                {picked.uploadLabel}
              </Text>
            </Button>
            <Button size="sm" variant="ghost" onPress={picked.cancel} disabled={uploading}>
              <Text className="text-sm font-medium text-foreground">Cancel</Text>
            </Button>
          </View>
        </View>
      )}

      {uploadError && (
        <View className="mb-3 flex-row items-center gap-1.5">
          <AlertCircle size={14} className="shrink-0 text-destructive" />
          <Text className="flex-1 text-sm text-destructive">{uploadError}</Text>
        </View>
      )}

      {gallery.loadFailed && picked.count === 0 ? (
        <LoadFailed message="Couldn't load photos" onRetry={gallery.reload} />
      ) : photos.length === 0 && picked.count === 0 ? (
        <Pressable
          onPress={() => isOnline && void pickFromCamera()}
          disabled={!isOnline}
          accessibilityRole="button"
          className={cn(
            'items-center rounded-3xl border border-border/60 bg-card px-6 py-8',
            !isOnline && 'opacity-60'
          )}
        >
          <View className="mb-3 rounded-2xl bg-muted/60 p-4">
            <Camera size={24} className="text-muted-foreground" />
          </View>
          <Text className="text-sm font-medium text-foreground">No photos yet</Text>
          {isOnline && <Text className="mt-0.5 text-xs text-muted-foreground">Tap to take the first one</Text>}
        </Pressable>
      ) : (
        <View className="flex-row flex-wrap gap-2">{ordered.map(renderThumb)}</View>
      )}

      {openIndex !== null && photos[openIndex] && (
        <Lightbox
          photos={photos}
          photoUrls={urls}
          initialIndex={openIndex}
          onClose={gallery.close}
          onSetMain={gallery.setMain}
          onUpdateRoom={gallery.setRoomOf}
          onDelete={gallery.remove}
        />
      )}
    </View>
  );
}

interface LightboxProps {
  photos: Photo[];
  photoUrls: Record<string, string>;
  initialIndex: number;
  onClose: () => void;
  onSetMain: (photo: Photo) => void;
  onUpdateRoom: (photo: Photo, room: string) => void;
  onDelete: (photo: Photo) => void;
}

function Lightbox({ photos, photoUrls, initialIndex, onClose, onSetMain, onUpdateRoom, onDelete }: LightboxProps) {
  const [index, setIndex] = React.useState(initialIndex);
  const listRef = React.useRef<FlatList<Photo>>(null);
  const screenWidth = Dimensions.get('window').width;

  const navigate = React.useCallback(
    (direction: -1 | 1) => {
      const next = index + direction;
      if (next < 0 || next >= photos.length) return;
      listRef.current?.scrollToIndex({ index: next, animated: true });
      setIndex(next);
    },
    [index, photos.length]
  );

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / screenWidth);
    setIndex(Math.max(0, Math.min(next, photos.length - 1)));
  };

  const photo = photos[index];
  if (!photo) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 bg-black/95">
        <Pressable
          onPress={onClose}
          hitSlop={8}
          accessibilityLabel="Close lightbox"
          className="absolute right-3 top-3 z-10 h-11 w-11 items-center justify-center rounded-full bg-white/10"
        >
          <X size={22} className="text-white" />
        </Pressable>

        {/* Full-height row so the nav buttons center vertically via flexbox
            (avoids relying on percentage-based transforms, which RN does
            not support) without stealing touches from the swipe area. */}
        <View pointerEvents="box-none" className="absolute inset-0 z-10 flex-row items-center justify-between px-2">
          {index > 0 ? (
            <Pressable
              onPress={() => navigate(-1)}
              accessibilityLabel="Previous photo"
              className="h-11 w-11 items-center justify-center rounded-full bg-white/10"
            >
              <ChevronLeft size={22} className="text-white" />
            </Pressable>
          ) : (
            <View className="h-11 w-11" />
          )}
          {index < photos.length - 1 ? (
            <Pressable
              onPress={() => navigate(1)}
              accessibilityLabel="Next photo"
              className="h-11 w-11 items-center justify-center rounded-full bg-white/10"
            >
              <ChevronRight size={22} className="text-white" />
            </Pressable>
          ) : (
            <View className="h-11 w-11" />
          )}
        </View>

        <FlatList
          keyboardShouldPersistTaps="handled"
          ref={listRef}
          data={photos}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(p) => p.id}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, i) => ({ length: screenWidth, offset: screenWidth * i, index: i })}
          onMomentumScrollEnd={onMomentumScrollEnd}
          renderItem={({ item }) => (
            <View style={{ width: screenWidth }} className="flex-1 items-center justify-center px-4">
              {photoUrls[item.id] && (
                <Image
                  source={{ uri: photoUrls[item.id] }}
                  style={{ width: '100%', height: '70%' }}
                  contentFit="contain"
                  accessibilityLabel={item.room || 'Apartment photo'}
                />
              )}
            </View>
          )}
        />

        <View className="gap-3 px-4 pb-8 pt-4">
          <View className="flex-row flex-wrap items-center justify-center gap-2">
            <Text className="text-sm font-medium text-white/80" style={{ fontVariant: ['tabular-nums'] }}>
              {index + 1} / {photos.length}
            </Text>
            <Pressable
              onPress={() => onSetMain(photo)}
              accessibilityLabel={photo.is_main ? 'Main photo' : 'Set as main photo'}
              className={cn(
                'h-9 w-9 items-center justify-center rounded-full',
                photo.is_main ? 'bg-white/20' : 'bg-white/10'
              )}
            >
              <Star size={16} className={photo.is_main ? 'fill-current text-white' : 'text-white/70'} />
            </Pressable>
            <Pressable
              onPress={() => onDelete(photo)}
              accessibilityLabel="Delete photo"
              className="h-9 w-9 items-center justify-center rounded-full bg-white/10"
            >
              <Trash2 size={16} className="text-white/70" />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1.5 self-center px-1">
            <Pressable
              onPress={() => onUpdateRoom(photo, '')}
              className={cn('rounded-full px-2.5 py-1', !photo.room ? 'bg-white/25' : 'bg-white/10')}
            >
              <Text className="text-xs text-white/80">No room</Text>
            </Pressable>
            {ROOM_OPTIONS.map((room) => (
              <Pressable
                key={room}
                onPress={() => onUpdateRoom(photo, room)}
                className={cn('rounded-full px-2.5 py-1', photo.room === room ? 'bg-white/25' : 'bg-white/10')}
              >
                <Text className="text-xs text-white/80">{room}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
