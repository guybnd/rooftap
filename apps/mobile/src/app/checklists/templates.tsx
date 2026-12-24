// HOUP-79: native Checklists — group-shared checklist templates manager.
// Faithful port of apps/web/src/app/checklists/templates/page.tsx: list every
// group template (seeded starters + user-authored), create/edit/delete them.
// The web page's hand-rolled `fixed inset-0` modal editor becomes a
// BottomSheet (Hearth M4: sheets, not modals); `confirm(...)` becomes a native
// themed dialog.alert confirm.
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronDown, ChevronRight, ChevronUp, ListChecks, Plus, Trash2, X } from '@homeup/ui/src/icons';
import {
  Text,
  BottomSheet,
  Button,
  EmptyState,
  HeroLede,
  Input,
  LeadingTile,
  ListGroup,
  ListItem,
  ListItemContent,
  ListItemMeta,
  ListItemTitle,
  ListItemTrailing,
  ScreenBackground,
  SegmentedControl,
} from '@homeup/ui';
import { typeMeta, CHECKLIST_TYPES, useChecklistTemplates, useTemplateEditor, type TemplateEditorProps } from '@homeup/core';
import { useDataCache } from '@/lib/data-cache';
import { getCurrentSupabaseClient } from '@/lib/supabase-client';
import { NoGroupScreen } from '@/components/no-group-screen';
import { checklistTypeIcon } from '@/features/checklists/checklist-ui';

export default function ChecklistTemplatesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { group, currentUserId } = useDataCache();

  const { templates, summary, create, edit, editor } = useChecklistTemplates(group?.id, currentUserId);

  if (!group) {
    return <NoGroupScreen />;
  }

  return (
    <ScreenBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 96 }}
      >
        {/* §11 section screen head: back + the screen's name as a micro label,
            New on the right; then the Hero lede (H1), mirroring web. */}
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="-ml-2 h-11 w-11 items-center justify-center rounded-lg"
          >
            <ArrowLeft size={20} className="text-muted-foreground" />
          </Pressable>
          <Text className="flex-1 text-micro-label uppercase text-muted-foreground">Templates</Text>
          <Button size="sm" onPress={create}>
            <Plus size={14} className="text-primary-foreground" />
            <Text className="text-sm font-medium text-primary-foreground">New template</Text>
          </Button>
        </View>
        <HeroLede
          value={templates.length}
          label={templates.length === 1 ? 'template' : 'templates'}
          caption="Shared with your group"
        />

        {templates.length === 0 ? (
          <EmptyState icon={ListChecks} title="No templates yet" description="Starters are on their way, or create your own." />
        ) : (
          // Tap a row to edit it; Delete lives in the editor (E4), not as a
          // resting row icon (§6).
          <ListGroup>
            {templates.map((tpl) => (
              <ListItem key={tpl.id} onPress={() => edit(tpl.id)} accessibilityLabel={`Edit ${tpl.title}`}>
                <LeadingTile sectionId="checklists" Icon={checklistTypeIcon(tpl.default_type)} size="md" />
                <ListItemContent>
                  <ListItemTitle>{tpl.title}</ListItemTitle>
                  <ListItemMeta>
                    <Text className="text-caption text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                      {summary(tpl)}
                    </Text>
                  </ListItemMeta>
                </ListItemContent>
                <ListItemTrailing>
                  <ChevronRight size={16} className="text-muted-foreground" />
                </ListItemTrailing>
              </ListItem>
            ))}
          </ListGroup>
        )}
      </ScrollView>

      {editor && <TemplateEditor key={editor.key} {...editor.props} />}
    </ScreenBackground>
  );
}

function TemplateEditor(props: TemplateEditorProps) {
  const { template, onClose, onDelete } = props;
  const form = useTemplateEditor(props);

  return (
    <BottomSheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      showHandle={false}
    >
      <View style={{ maxHeight: 560 }}>
        <View className="flex-row items-center justify-between border-b border-border/60 px-4 pb-3 pt-3">
          <Text className="font-heading text-title font-medium text-foreground">{template ? 'Edit template' : 'New template'}</Text>
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close">
            <X size={18} className="text-muted-foreground" />
          </Pressable>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 py-4">
          <View className="gap-1.5">
            <Text className="text-caption font-medium text-muted-foreground">Title</Text>
            <Input value={form.title} onChangeText={form.setTitle} placeholder="e.g. Weekly reset, Trip packing…" autoFocus maxLength={80} />
          </View>

          <View className="gap-1.5">
            <Text className="text-caption font-medium text-muted-foreground">Default type</Text>
            <SegmentedControl
              options={CHECKLIST_TYPES.map((t) => {
                const Icon = checklistTypeIcon(t);
                return {
                  value: t,
                  label: typeMeta(t).label,
                  icon: <Icon size={14} className={form.type === t ? 'text-foreground' : 'text-muted-foreground'} />,
                };
              })}
              value={form.type}
              onChange={form.setType}
              accessibilityLabel="Default type"
            />
            <Text className="text-xs text-muted-foreground">{form.typeNote}</Text>
          </View>

          {form.type === 'repeating' && (
            <View className="gap-1.5">
              <Text className="text-caption font-medium text-muted-foreground">Renews every (days)</Text>
              <Input value={form.cadence} onChangeText={form.setCadence} placeholder="7" keyboardType="number-pad" className="w-24" />
            </View>
          )}

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text className="text-caption font-medium text-muted-foreground">Items</Text>
              <Text className="text-caption text-muted-foreground">{form.lines.length}</Text>
            </View>
            {form.lines.map((d, idx) => (
              <View key={d.key} className="flex-row items-center gap-2 rounded-xl bg-muted/50 px-2 py-1.5">
                <View className="flex-col">
                  <Pressable
                    onPress={() => form.moveLine(d.key, -1)}
                    disabled={idx === 0}
                    hitSlop={{ left: 4, right: 4 }}
                    accessibilityLabel="Move item up"
                    className="h-5 w-8 items-center justify-center"
                  >
                    <ChevronUp size={16} className={idx === 0 ? 'text-muted-foreground/30' : 'text-muted-foreground'} />
                  </Pressable>
                  <Pressable
                    onPress={() => form.moveLine(d.key, 1)}
                    disabled={idx === form.lines.length - 1}
                    hitSlop={{ left: 4, right: 4 }}
                    accessibilityLabel="Move item down"
                    className="h-5 w-8 items-center justify-center"
                  >
                    <ChevronDown size={16} className={idx === form.lines.length - 1 ? 'text-muted-foreground/30' : 'text-muted-foreground'} />
                  </Pressable>
                </View>
                <Input
                  value={d.label}
                  onChangeText={(v) => form.setLine(d.key, { label: v })}
                  placeholder="Item label…"
                  className="min-w-0 flex-1 border-0 bg-transparent px-0"
                />
                {form.type === 'shopping' && (
                  <Input
                    value={d.costDollars}
                    onChangeText={(v) => form.setLine(d.key, { costDollars: v })}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    className="w-16"
                  />
                )}
                <Pressable
                  onPress={() => form.removeLine(d.key)}
                  hitSlop={4}
                  accessibilityLabel="Remove item"
                  className="-mr-1 h-9 w-9 items-center justify-center rounded-lg"
                >
                  <Trash2 size={16} className="text-muted-foreground" />
                </Pressable>
              </View>
            ))}
            <Button variant="ghost" size="sm" className="h-11" onPress={form.addLine}>
              <Plus size={14} className="text-foreground" />
              <Text className="text-sm text-foreground">Add item</Text>
            </Button>
          </View>

          {onDelete && (
            <Pressable
              onPress={onDelete}
              accessibilityRole="button"
              className="min-h-11 flex-row items-center gap-1.5 border-t border-border/60 pt-3"
            >
              <Trash2 size={16} className="text-destructive" />
              <Text className="text-body font-medium text-destructive">Delete template</Text>
            </Pressable>
          )}
        </ScrollView>

        <View className="flex-row gap-2 border-t border-border/60 px-4 py-3">
          <View className="flex-1">
            <Button onPress={form.submit} disabled={!form.canSave}>
              {template ? 'Save changes' : 'Create template'}
            </Button>
          </View>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
        </View>
      </View>
    </BottomSheet>
  );
}
