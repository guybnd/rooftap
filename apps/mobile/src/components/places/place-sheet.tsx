// Places (HOUP-836, Guy's picks place A + rentlog A): one place's page, in
// the mock's order. The band (place name, Places, Edit); the Hero (rent a
// month, from the linked Costs line, in the household currency: Guy's pick
// on Dec 11) with this month's rent under it; the "We are paid for it / We
// pay for it" chips; Mortgage, Lease and Tenants, each read from a linked
// item; "Assigned to this place" (Policies, Files and contracts, Contacts,
// To-dos, Cost lines) with "+ Assign"; and the rent grid. The place keeps
// only its name, country and role (Guy's reuse rule). Every value comes from
// core usePlace.
// Web twin: apps/web/src/components/places/place-sheet.tsx.
import * as React from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import {
  CalendarDays,
  House,
  KeyRound,
  Landmark,
  ListChecks,
  Shield,
  UserRound,
} from "lucide-react-native";
import {
  PLACE_ROLE_LABEL,
  assignablePickerChoices,
  placeChipFill,
  rentLastDay,
  rentDefaultDay,
  todayISO,
  usePlace,
  type AssignableItem,
  type Place,
  type PlaceRole,
  type RentCell,
  type RentStatus,
} from "@homeup/core";
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  ChoiceChips,
  DatePicker,
  Input,
  LeadingTile,
  PropertyGroup,
  PropertyIcon,
  PropertyRow,
  Text,
} from "@homeup/ui";
import { getCurrentSupabaseClient } from "@/lib/supabase-client";
import { FilesRow } from "@/components/documents/files-row";
import { ContactRow } from "@/components/contacts/contact-row";
import { AssignedRow } from "@/components/assets/assigned-row";
import { MonthGrid } from "./month-grid";

// The mock's glyphs: a bank, a key, a person.
const FACT_ICON = {
  mortgage: Landmark,
  lease: KeyRound,
  tenants: UserRound,
} as const;
const ROLES = (["we_are_paid", "we_pay"] as const).map((value) => ({
  value,
  label: PLACE_ROLE_LABEL[value],
}));
const RENT_CHOICES: { value: RentStatus | "missing"; label: string }[] = [
  { value: "in", label: "In" },
  { value: "late", label: "Late" },
  { value: "missing", label: "Not in" },
];
const getClient = () => getCurrentSupabaseClient();

export function PlaceSheet({
  open,
  onOpenChange,
  groupId,
  currentUserId,
  place,
  onEdit,
  onRole,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  place: Place | null;
  onEdit: (p: Place) => void;
  onRole: (p: Place, role: PlaceRole) => void;
}) {
  const router = useRouter();
  const api = usePlace({
    groupId,
    currentUserId,
    placeId: place?.id,
    getClient,
  });
  const [assigning, setAssigning] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [monthKey, setMonth] = React.useState<string | null>(null);
  if (!place || !api.view) return null;
  const v = api.view;
  const go = (href: string) => {
    // The sheet is its own window: close it, or it stays over the next screen.
    onOpenChange(false);
    router.push(href as never);
  };
  const row = (type: "insurance_policy" | "household_task" | "cost_item") => ({
    linked: api.lists[type].linked,
    candidates: api.lists[type].candidates,
    onOpen: (item: AssignableItem) => go(item.href),
    onAssign: (id: string) => api.assign(type, id),
    onRemove: (item: AssignableItem) => api.unassign(type, item.id),
  });
  const value = (id: string) =>
    v.assigned.find((a) => a.id === id)?.value ?? "None";
  // The picked month is read fresh from the grid, so its words follow each change.
  const month: RentCell | null =
    v.cells.find((c) => c.month === monthKey) ?? null;
  const rentRow = month ? api.rentRow(month.month) : null;
  const assignChoices = assignablePickerChoices(
    api.assignOptions.map((o) => ({
      id: o.value,
      title: o.primary,
      value: o.group.label,
      href: "",
    })),
    query,
  );

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4">
      {/* The band: which place, and Edit. */}
      <View className="flex-row items-center gap-3 border-b border-border bg-muted/50 px-4 pb-2 pt-1">
        <LeadingTile sectionId="places" Icon={House} size="md" />
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className="text-sm font-semibold text-foreground"
          >
            {place.name}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            Places
          </Text>
        </View>
        <Button
          variant="ghost"
          size="sm"
          onPress={() => onEdit(place)}
          accessibilityLabel={`Edit ${place.name}`}
        >
          <Text className="text-sm font-medium text-foreground">Edit</Text>
        </Button>
      </View>
      <BottomSheetScrollView
        contentContainerClassName="gap-4 px-4 pb-6 pt-3"
        keyboardShouldPersistTaps="handled"
      >
        <View className="px-1">
          <Text
            className="font-heading text-foreground"
            style={{
              fontSize: 40,
              lineHeight: 44,
              fontVariant: ["tabular-nums"],
            }}
          >
            {v.hero.value ?? "No rent line"}
          </Text>
          <Text className="mt-1 text-muted-foreground" style={{ fontSize: 13 }}>
            {v.hero.value
              ? `${v.hero.label} · ${v.heroLine}`
              : `Assign a Costs line as Rent · ${v.heroLine}`}
          </Text>
        </View>

        <ChoiceChips<PlaceRole>
          sticker={placeChipFill("role")}
          options={ROLES}
          value={place.role}
          onChange={(r) => onRole(place, r)}
          accessibilityLabel="Money"
        />

        <PropertyGroup>
          {v.facts.map((f) => (
            <PropertyRow
              key={f.id}
              id={`fact-${f.id}`}
              leading={<PropertyIcon Icon={FACT_ICON[f.id]} />}
              label={f.label}
              value={
                f.value ??
                (f.id === "lease"
                  ? "Link a file with an end date"
                  : f.id === "tenants"
                    ? "Link a contact"
                    : "Assign a cost line")
              }
              valueSet={f.value != null}
            />
          ))}
        </PropertyGroup>

        <View className="gap-1.5">
          <View className="flex-row items-center justify-between px-1 pt-1">
            <Text
              className="font-heading text-foreground"
              style={{ fontSize: 13 }}
            >
              Assigned to this place
            </Text>
            {api.assignOptions.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setAssigning((a) => !a)}
                hitSlop={8}
              >
                <Text
                  className="font-semibold text-foreground underline"
                  style={{ fontSize: 12.5 }}
                >
                  + Assign
                </Text>
              </Pressable>
            )}
          </View>
          {assigning && (
            <View className="gap-2 rounded-xl border border-dashed border-border p-2">
              <ChoiceChips
                options={assignChoices.map((c) => ({
                  value: c.id,
                  label: `${c.title} · ${c.value}`,
                }))}
                value={null}
                onChange={(key) => {
                  api.assignKey(key);
                  setAssigning(false);
                  setQuery("");
                }}
                accessibilityLabel="Assign to this place"
              />
              {api.assignOptions.length > 6 && (
                <Input
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search"
                  accessibilityLabel="Search what to assign"
                />
              )}
            </View>
          )}
          <PropertyGroup>
            {api.enabled.policies && (
              <AssignedRow
                id="policies"
                sectionId="insurance"
                Icon={Shield}
                label="Policies"
                value={value("policies")}
                pickLabel="From Insurance"
                {...row("insurance_policy")}
              />
            )}
            {api.enabled.files && (
              <FilesRow
                groupId={groupId}
                entityType="place"
                entityId={place.id}
                label="Files and contracts"
                files={api.files}
              />
            )}
            {api.enabled.contacts && (
              <ContactRow
                groupId={groupId}
                entityType="place"
                entityId={place.id}
                label="Contacts"
                value={value("contacts")}
                onNavigate={() => onOpenChange(false)}
              />
            )}
            {api.enabled.tasks && (
              <AssignedRow
                id="todos"
                sectionId="household"
                Icon={ListChecks}
                label="To-dos"
                value={value("todos")}
                pickLabel="From To-dos"
                {...row("household_task")}
              />
            )}
            {api.enabled.costs && (
              <AssignedRow
                id="costs"
                sectionId="costs"
                hue="lime"
                Icon={CalendarDays}
                label="Cost lines"
                value={value("costs")}
                pickLabel="From Costs"
                {...row("cost_item")}
                onRole={(item, role) => api.assign("cost_item", item.id, role)}
              />
            )}
          </PropertyGroup>
        </View>

        <View className="gap-1.5">
          <View className="flex-row items-center justify-between px-1 pt-1">
            <Text
              className="font-heading text-foreground"
              style={{ fontSize: 13 }}
            >
              {place.role === "we_pay"
                ? "Rent paid this year"
                : "Rent this year"}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMonth(`${todayISO().slice(0, 7)}-01`)}
              hitSlop={8}
            >
              <Text
                className="font-semibold text-foreground underline"
                style={{ fontSize: 12.5 }}
              >
                Log
              </Text>
            </Pressable>
          </View>
          <View
            className="rounded-2xl border border-border bg-card"
            style={{ paddingHorizontal: 14, paddingVertical: 12 }}
          >
            <MonthGrid
              cells={v.cells}
              selected={month?.month}
              onPick={(c) => setMonth(monthKey === c.month ? null : c.month)}
            />
            {month && (
              <View className="mt-3 gap-2 border-t border-border pt-3">
                <Text className="text-sm font-medium text-foreground">
                  {month.description}
                </Text>
                <ChoiceChips<RentStatus | "missing">
                  sticker={placeChipFill(rentRow?.status ?? "missing")}
                  options={RENT_CHOICES}
                  value={rentRow?.status ?? "missing"}
                  onChange={(s) => {
                    if (s === "missing") api.clearRent(month.month);
                    else
                      api.logRent(
                        month.month,
                        s,
                        rentRow?.came_in_on ??
                          rentDefaultDay(month.month, todayISO()),
                      );
                  }}
                  accessibilityLabel={`Rent for ${month.label}`}
                />
                {rentRow && (
                  <DatePicker
                    label="Came in on"
                    value={rentRow.came_in_on ?? ""}
                    onChange={(d) =>
                      api.logRent(month.month, rentRow.status, d || null)
                    }
                    min={month.month}
                    max={rentLastDay(month.month, rentRow.status, todayISO())}
                    chips={false}
                  />
                )}
              </View>
            )}
          </View>
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
