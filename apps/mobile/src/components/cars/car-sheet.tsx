// Cars (HOUP-873, Guy's pick assets B and his reuse rule): one car's page,
// in the car mock's order. The band (car name, Cars, Edit); the Hero (the
// next date: "Rego in 23 days") with the car's line under it; Rego, Warranty
// and Service, each read from a linked file or care job; "Assigned to this
// car" (Policies, Files, Contacts, each care job, Cost lines) with
// "+ Assign". The car keeps only its name and plate. Every value comes from
// core useCar; the page itself is the shared AssetSheet, as Places.
// Web twin: apps/web/src/components/cars/car-sheet.tsx.
import * as React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  CalendarDays,
  Car as CarIcon,
  Clock,
  KeyRound,
  Shield,
} from "lucide-react-native";
import {
  ASSET_COST_ROLES,
  useCar,
  type AssignableItem,
  type Car,
} from "@homeup/core";
import { PropertyGroup, PropertyIcon, PropertyRow } from "@homeup/ui";
import { getCurrentSupabaseClient } from "@/lib/supabase-client";
import { FilesRow } from "@/components/documents/files-row";
import { ContactRow } from "@/components/contacts/contact-row";
import {
  AssignedItemRow,
  AssignedRow,
  ItemActions,
} from "@/components/assets/assigned-row";
import { AssetSheet, AssignedSection } from "@/components/assets/asset-sheet";

// The mock's glyphs: a key, a shield, a calendar.
const FACT_ICON = {
  rego: KeyRound,
  warranty: Shield,
  service: CalendarDays,
} as const;
const FACT_EMPTY = {
  rego: "Link a rego paper with an end date",
  warranty: "Link a warranty with an end date",
  service: "Assign a service care job",
} as const;
const getClient = () => getCurrentSupabaseClient();

export function CarSheet({
  open,
  onOpenChange,
  groupId,
  currentUserId,
  car,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string | null | undefined;
  currentUserId: string | null | undefined;
  car: Car | null;
  onEdit: (c: Car) => void;
}) {
  const router = useRouter();
  const api = useCar({ groupId, currentUserId, carId: car?.id, getClient });
  if (!car || !api.view) return null;
  const v = api.view;
  const go = (href: string) => {
    // The sheet is its own window: close it, or it stays over the next screen.
    onOpenChange(false);
    router.push(href as never);
  };
  const row = (type: "insurance_policy" | "cost_item") => ({
    linked: api.lists[type].linked,
    candidates: api.lists[type].candidates,
    onOpen: (item: AssignableItem) => go(item.href),
    onAssign: (id: string) => api.assign(type, id),
    onRemove: (item: AssignableItem) => api.unassign(type, item.id),
  });
  const value = (id: string) =>
    v.assigned.find((a) => a.id === id)?.value ?? "None";
  // The care job behind the Service fact: its row opens it or takes it off.
  const service =
    api.lists.care_job.linked.find((j) => j.id === api.serviceJobId) ?? null;

  return (
    <AssetSheet
      open={open}
      onOpenChange={onOpenChange}
      sectionId="cars"
      Icon={CarIcon}
      name={car.name}
      section="Cars"
      onEdit={() => onEdit(car)}
      hero={v.hero.value ?? "Nothing dated yet"}
      heroLine={
        v.hero.value
          ? v.hero.line
          : `Link the rego paper to see when it runs out · ${v.hero.line}`
      }
      heroSize={30}
    >
      <PropertyGroup>
        {v.facts.map((f) => (
          <PropertyRow
            key={f.id}
            id={`fact-${f.id}`}
            leading={<PropertyIcon Icon={FACT_ICON[f.id]} />}
            label={f.label}
            value={f.value ?? FACT_EMPTY[f.id]}
            valueSet={f.value != null}
          >
            {f.id === "service" && service ? (
              <ItemActions
                onOpen={() => go(service.href)}
                onRemove={() => api.unassign("care_job", service.id)}
              />
            ) : undefined}
          </PropertyRow>
        ))}
      </PropertyGroup>

      <View>
        <AssignedSection
          noun="car"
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
              entityType="car"
              entityId={car.id}
              label="Files"
              value={value("files")}
              files={api.files}
            />
          )}
          {api.enabled.contacts && (
            <ContactRow
              groupId={groupId}
              entityType="car"
              entityId={car.id}
              label="Contacts"
              value={value("contacts")}
              onNavigate={() => onOpenChange(false)}
            />
          )}
          {api.enabled.care &&
            api.lists.care_job.linked
              .filter((job) => job.id !== api.serviceJobId)
              .map((job) => (
              <AssignedItemRow
                key={job.id}
                sectionId="home-care"
                hue="sun"
                Icon={Clock}
                item={{
                  ...job,
                  value:
                    v.assigned.find((a) => a.itemId === job.id)?.value ??
                    job.value,
                }}
                onOpen={(i) => go(i.href)}
                onRemove={(i) => api.unassign("care_job", i.id)}
              />
            ))}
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
              roles={ASSET_COST_ROLES.car}
            />
          )}
        </AssignedSection>
      </View>
    </AssetSheet>
  );
}
