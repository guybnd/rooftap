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
  ASSET_COST_ROLES,
  PLACE_ROLE_LABEL,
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
  ChoiceChips,
  DatePicker,
  PropertyGroup,
  PropertyIcon,
  PropertyRow,
  Text,
} from "@homeup/ui";
import { getCurrentSupabaseClient } from "@/lib/supabase-client";
import { FilesRow } from "@/components/documents/files-row";
import { ContactRow } from "@/components/contacts/contact-row";
import { AssignedRow } from "@/components/assets/assigned-row";
import { AssetSheet, AssignedSection } from "@/components/assets/asset-sheet";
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


  return (
    <AssetSheet
      open={open}
      onOpenChange={onOpenChange}
      sectionId="places"
      Icon={House}
      name={place.name}
      section="Places"
      onEdit={() => onEdit(place)}
      hero={v.hero.value ?? "No rent line"}
      heroLine={
        v.hero.value
          ? `${v.hero.label} · ${v.heroLine}`
          : `Assign a Costs line as Rent · ${v.heroLine}`
      }
    >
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

        <AssignedSection
          noun="place"
          options={api.assignOptions}
          onPick={api.assignKey}
        >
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
              roles={ASSET_COST_ROLES.place}
            />
          )}
        </AssignedSection>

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
    </AssetSheet>
  );
}
