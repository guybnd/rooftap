"use client";

// The New folder and Edit folder sheet (HOUP-1127, Guy's pick A of Dec 23
// 2026): the folder drawn large, its name, an Automatic chip, 21 pictures and
// ten colours. What each tap does is core's useFolderLookSheet. Phone twin:
// FolderLookSheet in @homeup/ui.
import { useRef, type RefObject } from "react";
import {
  FOLDER_PICTURES,
  useFolderLookSheet,
  type FolderLookSheetProps,
} from "@homeup/core";
import { CardSheet } from "@/components/ui/card-sheet";
import { Button } from "@/components/ui/button";
import { FolderGlyph, FolderPicture } from "@/components/ui/folder-picture";
import { Sparkles } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { ColourPicker, IconPicker, JumpsOnChange } from "@/components/ui/look-picker";
import { PickChip } from "@/components/ui/pick-chip";
import { Switch } from "@/components/ui/switch";

function FolderLookForm({ focusAt, typing, ...props }: FolderLookSheetProps & { focusAt: RefObject<HTMLElement | null>; typing: boolean }) {
  const { onOpenChange, looks } = props;
  const sheet = useFolderLookSheet(props);
  return (
    <form
      className="px-4 pb-2 pt-1 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        sheet.save();
      }}
    >
      <div className="mb-3 flex items-center gap-[18px]">
        {looks && (
          <JumpsOnChange of={`${sheet.face.icon} ${sheet.face.colour}`}>
            <FolderPicture {...sheet.face} size={112} />
          </JumpsOnChange>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <h2 ref={typing ? undefined : (focusAt as RefObject<HTMLHeadingElement | null>)} tabIndex={-1} className="text-base font-semibold text-foreground outline-none">
            {sheet.title}
          </h2>
          <Input
            value={sheet.draft.name}
            onChange={(e) => sheet.change({ type: "name", name: e.target.value })}
            placeholder="Name"
            aria-label="Folder name"
            autoComplete="off"
            ref={typing ? (focusAt as RefObject<HTMLInputElement | null>) : undefined}
            className="h-11"
          />
        </div>
      </div>

      {looks && (
        <>
          <PickChip role="switch" Icon={Sparkles} label="Automatic" on={sheet.automatic} onClick={() => sheet.change({ type: "automatic" })} />
          <IconPicker icons={FOLDER_PICTURES} draw={(icon) => <FolderGlyph icon={icon} />} picked={sheet.face.icon} colour={sheet.face.colour} onPick={(icon) => sheet.change({ type: "icon", icon })} />
          <ColourPicker picked={sheet.face.colour} onPick={(colour) => sheet.change({ type: "colour", colour })} />
          {sheet.expirySwitch && (
            <label className="mt-3 flex min-h-[54px] cursor-pointer items-center gap-2.5 border-t text-sm font-semibold">
              <span className="min-w-0 flex-1">{sheet.expirySwitch.label}</span>
              <Switch {...sheet.expirySwitch} />
            </label>
          )}
        </>
      )}

      <div className="mt-4 flex gap-2.5">
        <Button type="button" variant="outline" className="h-[42px] flex-1" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" className="h-[42px] flex-1" disabled={!sheet.canSave}>
          {sheet.submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function FolderLookSheet(props: FolderLookSheetProps) {
  const focusAt = useRef<HTMLElement>(null);
  // Someone changing a picture did not come to type: the title takes the focus, so no keyboard covers the pictures.
  const typing = !props.folder || !props.looks;
  return (
    <CardSheet open={props.open} onOpenChange={props.onOpenChange} className="sm:pb-0" popupProps={{ "aria-label": props.folder ? "Edit folder" : "New folder", initialFocus: focusAt }}>
      {/* Mounts with the sheet's content, so each opening starts from its folder. */}
      <FolderLookForm {...props} focusAt={focusAt} typing={typing} />
    </CardSheet>
  );
}
