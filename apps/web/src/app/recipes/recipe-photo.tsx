'use client';

// A recipe's picture at the top of the recipe, and the way to change it:
// take a photo (the camera on a phone), upload a picture, or remove it.
// Pictures live in core recipes/photos.ts's bucket; the Assistant may have
// copied one from the page it saved the recipe from, and if that one is
// wrong this is where it gets replaced.
// Native twin: apps/mobile/src/features/recipes/recipe-photo.tsx.

import { useRef, useState } from 'react';
import { toast } from '@/lib/toast';
import { Camera, ImagePlus, Trash2 } from "@/components/ui/icons";
import { RECIPE_PHOTO_MAX_SIDE, removeRecipePhoto, uploadRecipePhoto, useRecipePhotoUrl, type Recipe } from '@homeup/core';
import { createClient } from '@/lib/supabase/client';
import { PopMenu, MenuItem } from '@/app/setup/pop-menu';
import { cn } from '@/lib/utils';

/** The picture shrunk to RECIPE_PHOTO_MAX_SIDE on its longest side, as a JPEG, upright. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, RECIPE_PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/jpeg', 0.82));
}

export function RecipePhoto({
  recipe,
  groupId,
  canChange,
  onChange,
}: {
  recipe: Recipe;
  groupId: string;
  /** The server keeps recipe pictures (recipes.photos). */
  canChange: boolean;
  /** Saves the new path on the recipe (null removes it). */
  onChange: (path: string | null) => void;
}) {
  const url = useRecipePhotoUrl(recipe.photo_path);
  const [busy, setBusy] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const has = !!recipe.photo_path;

  if (!has && !canChange) return null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const old = recipe.photo_path ?? null;
    try {
      const body = await shrink(file);
      const supabase = createClient();
      const path = await uploadRecipePhoto(supabase, { groupId, recipeId: recipe.id, body, mimeType: 'image/jpeg' });
      onChange(path);
      if (old) void removeRecipePhoto(supabase, old);
    } catch {
      toast.error("That picture didn't upload. Try another one.");
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    const old = recipe.photo_path ?? null;
    onChange(null);
    if (old) void removeRecipePhoto(createClient(), old);
  };

  const menu = (trigger: React.ReactNode, triggerClassName: string, label: string) => (
    <PopMenu trigger={trigger} triggerClassName={triggerClassName} triggerLabel={label} mobileSheet align="right" width="w-52">
      {(close) => (
        <>
          <MenuItem icon={<Camera className="h-3.5 w-3.5" />} onClick={() => { close(); cameraInput.current?.click(); }}>
            Take a photo
          </MenuItem>
          <MenuItem icon={<ImagePlus className="h-3.5 w-3.5" />} onClick={() => { close(); fileInput.current?.click(); }}>
            Upload a picture
          </MenuItem>
          {has && (
            <MenuItem danger icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => { close(); remove(); }}>
              Remove picture
            </MenuItem>
          )}
        </>
      )}
    </PopMenu>
  );

  const inputs = (
    <>
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </>
  );

  if (!has) {
    return (
      <div>
        {inputs}
        {menu(
          <span className="inline-flex items-center gap-2">
            <Camera className="h-4 w-4" />
            {busy ? 'Adding picture…' : 'Add a picture'}
          </span>,
          'inline-flex min-h-11 items-center text-sm font-medium text-primary hover:text-primary/80',
          'Add a picture'
        )}
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-3xl border border-border/60 bg-muted shadow-[var(--card-shadow)]">
      {inputs}
      <div className="aspect-[16/9] w-full">
        {url && (
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage link, not a static asset
          <img src={url} alt={recipe.title} className={cn('h-full w-full object-cover', busy && 'opacity-60')} />
        )}
      </div>
      {canChange && (
        <div className="absolute bottom-3 right-3">
          {menu(
            <span className="inline-flex items-center gap-1.5">
              <Camera className="h-4 w-4" />
              {busy ? 'Changing…' : 'Change'}
            </span>,
            'inline-flex h-9 items-center rounded-lg bg-background/90 px-3 text-sm font-medium text-foreground shadow-sm backdrop-blur hover:bg-background',
            'Change picture'
          )}
        </div>
      )}
    </div>
  );
}
