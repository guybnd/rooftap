// The New folder and Edit folder sheet (HOUP-1127, Guy's pick A of Dec 23
// 2026): the folder drawn large, its name, an Automatic chip, 21 pictures and
// ten colours. The picture follows the name until someone taps one. What each
// tap does is core's useFolderLookSheet. Web twin:
// apps/web/src/components/documents/folder-look-sheet.tsx.
import * as React from 'react';
import { View } from 'react-native';
import {
  FOLDER_PICTURES,
  useFolderLookSheet,
  type TileColour,
  type FolderIcon,
  type FolderLookSheetProps,
} from '@homeup/core';
import { Sparkles } from '../icons';
import { usePopRowRule } from '../theme/sketch';
import { BottomSheet, withSheetPresence } from './bottom-sheet';
import { Button } from './button';
import { FolderGlyph, FolderPicture } from './folder-picture';
import { Input } from './input';
import { ColourPicker, IconPicker, JumpsOnChange } from './look-picker';
import { PickChip } from './pick-chip';
import { Switch } from './switch';
import { Text } from './text';

const folderGlyph = (icon: FolderIcon, color: string) => <FolderGlyph icon={icon} size={20} color={color} />;

function FolderLookSheetView(props: FolderLookSheetProps) {
  const { open, onOpenChange, folder, looks } = props;
  const sheet = useFolderLookSheet(props);
  const { change } = sheet;
  const rule = usePopRowRule();
  const pickIcon = React.useCallback((icon: FolderIcon) => change({ type: 'icon', icon }), [change]);
  const pickColour = React.useCallback((colour: TileColour) => change({ type: 'colour', colour }), [change]);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <View className="px-4 pb-6">
        <View className="flex-row items-center" style={{ gap: 18, marginBottom: 12 }}>
          {looks ? (
            <JumpsOnChange of={`${sheet.face.icon} ${sheet.face.colour}`}>
              <FolderPicture {...sheet.face} size={112} />
            </JumpsOnChange>
          ) : null}
          <View className="min-w-0 flex-1 gap-2">
            <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
              {sheet.title}
            </Text>
            <Input
              value={sheet.draft.name}
              onChangeText={(name) => change({ type: 'name', name })}
              placeholder="Name"
              accessibilityLabel="Folder name"
              // Someone changing a picture did not come to type.
              autoFocus={!folder || !looks}
              returnKeyType="done"
              onSubmitEditing={sheet.save}
            />
          </View>
        </View>

        {looks ? (
          <>
            <PickChip role="switch" Icon={Sparkles} label="Automatic" on={sheet.automatic} onPress={() => change({ type: 'automatic' })} />
            <IconPicker icons={FOLDER_PICTURES} draw={folderGlyph} picked={sheet.face.icon} colour={sheet.face.colour} onPick={pickIcon} />
            <ColourPicker picked={sheet.face.colour} onPick={pickColour} />
            {sheet.expirySwitch ? (
              <View className="flex-row items-center border-t border-border" style={[{ minHeight: 54, marginTop: 12, gap: 10 }, rule]}>
                <Text className="min-w-0 flex-1 text-sm font-semibold text-foreground">{sheet.expirySwitch.label}</Text>
                <Switch {...sheet.expirySwitch} />
              </View>
            ) : null}
          </>
        ) : null}

        <View className="flex-row" style={{ gap: 10, marginTop: 12 }}>
          <Button variant="outline" className="h-[42px] flex-1" onPress={() => onOpenChange(false)}>
            <Text>Cancel</Text>
          </Button>
          <Button className="h-[42px] flex-1" onPress={sheet.save} disabled={!sheet.canSave}>
            <Text>{sheet.submitLabel}</Text>
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}

/** Mounts only while open, so a closed sheet costs its screen nothing and each opening starts from its folder. */
export const FolderLookSheet = withSheetPresence(FolderLookSheetView);
