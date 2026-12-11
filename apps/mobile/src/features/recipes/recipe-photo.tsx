// A recipe's picture at the top of the recipe, and the way to change it:
// take a photo, pick one from the gallery, or remove it. The phone can't
// shrink a photo itself, so it sends the file to POST /api/recipe-photo,
// which shrinks and stores it and answers with the path; the screen then
// saves the path on the recipe (core recipes/photos.ts).
// Web twin: apps/web/src/app/recipes/recipe-photo.tsx.
import { authGateway } from "@homeup/core";
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Camera } from 'lucide-react-native';
import { Text, haptics, toast, useRowMenuSheet } from '@homeup/ui';
import { removeRecipePhoto, useRecipePhotoUrl, type Recipe } from '@homeup/core';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { getStoredServer } from '@/lib/server-config';

type Source = 'camera' | 'library';

async function pickPhoto(source: Source): Promise<string | null> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    toast.error(source === 'camera' ? 'Rooftap needs the camera to take a picture.' : 'Rooftap needs your photos to pick a picture.');
    return null;
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: true, aspect: [16, 9] };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.[0]) return null;
  return result.assets[0].uri;
}

/** Sends the picture to the server, which shrinks and stores it; its storage path. */
async function uploadPhoto(recipeId: string, uri: string): Promise<string> {
  const server = await getStoredServer();
  if (!server) throw new Error('No server');
  const {
    data: { session },
  } = await authGateway.getSession(getCurrentSupabaseClient());
  const res = await FileSystem.uploadAsync(`${server.origin}/api/recipe-photo?recipe=${encodeURIComponent(recipeId)}`, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': 'image/jpeg', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`Upload failed (${res.status})`);
  const body = JSON.parse(res.body) as { path?: string };
  if (!body.path) throw new Error('No path');
  return body.path;
}

export function RecipePhoto({
  recipe,
  canChange,
  onChange,
}: {
  recipe: Recipe;
  /** The server keeps recipe pictures (recipes.photos). */
  canChange: boolean;
  /** Saves the new path on the recipe (null removes it). */
  onChange: (path: string | null) => void;
}) {
  const url = useRecipePhotoUrl(recipe.photo_path);
  const [busy, setBusy] = React.useState(false);
  const menu = useRowMenuSheet();
  const has = !!recipe.photo_path;

  if (!has && !canChange) return null;

  const change = async (source: Source) => {
    const uri = await pickPhoto(source);
    if (!uri) return;
    setBusy(true);
    const old = recipe.photo_path ?? null;
    try {
      const path = await uploadPhoto(recipe.id, uri);
      onChange(path);
      haptics.success();
      if (old) void removeRecipePhoto(getCurrentSupabaseClient(), old);
    } catch {
      toast.error("That picture didn't upload. Try another one.");
    } finally {
      setBusy(false);
    }
  };

  const openMenu = () =>
    menu.open({
      title: has ? 'Change picture' : 'Add a picture',
      kind: recipe.title,
      actions: [
        { id: 'camera', label: 'Take a photo', group: 'edit', icon: 'camera', run: () => void change('camera') },
        { id: 'library', label: 'Choose from photos', group: 'edit', icon: 'image', run: () => void change('library') },
        has && {
          id: 'remove',
          label: 'Remove picture',
          group: 'danger',
          icon: 'delete',
          danger: true,
          run: () => {
            const old = recipe.photo_path ?? null;
            onChange(null);
            if (old) void removeRecipePhoto(getCurrentSupabaseClient(), old);
          },
        },
      ],
    });

  if (!has) {
    return (
      <>
        <Pressable onPress={openMenu} accessibilityRole="button" className="min-h-11 flex-row items-center gap-2 self-start">
          <Camera size={16} className="text-primary" />
          <Text className="text-sm font-medium text-primary">{busy ? 'Adding picture…' : 'Add a picture'}</Text>
        </Pressable>
        {menu.sheet}
      </>
    );
  }

  return (
    <>
      <View className="overflow-hidden rounded-3xl border border-border/60 bg-muted" style={{ aspectRatio: 16 / 9 }}>
        {url ? (
          <Image
            source={{ uri: url, cacheKey: recipe.photo_path ?? undefined }}
            style={{ width: '100%', height: '100%', opacity: busy ? 0.6 : 1 }}
            contentFit="cover"
            transition={150}
            accessibilityLabel={recipe.title}
          />
        ) : null}
        {canChange && (
          <Pressable
            onPress={openMenu}
            accessibilityRole="button"
            accessibilityLabel="Change picture"
            className="absolute bottom-3 right-3 h-9 flex-row items-center gap-1.5 rounded-lg bg-background/90 px-3"
          >
            <Camera size={16} className="text-foreground" />
            <Text className="text-sm font-medium text-foreground">{busy ? 'Changing…' : 'Change'}</Text>
          </Pressable>
        )}
      </View>
      {menu.sheet}
    </>
  );
}
