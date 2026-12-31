// Contacts (HOUP-839, Guy's pick 5 A): one contact's page, as in the mock.
// The band (Contact, Contacts, Edit), the name as the Hero with its role and
// country under it, then Phone, Email and Office, then what it is linked to:
// policies, then to-dos with how long until they are due. Phone and Email
// call and write. Every value comes from core (contacts.ts).
// Web twin: apps/web/src/components/contacts/contact-sheet.tsx.
import * as React from "react";
import { Linking, Pressable, View } from "react-native";
import { HeartPulse, Clock, Contact as ContactIcon, Car, House, Mail, MapPin, Phone, Shield } from '@homeup/ui/src/icons';
import {
  BottomSheet,
  BottomSheetScrollView,
  Button,
  LeadingTile,
  ListItem,
  ListItemContent,
  ListItemLeading,
  ListItemTitle,
  ListItemTrailing,
  PropertyGroup,
  PropertyIcon,
  PropertyRow,
  Text,
} from "@homeup/ui";
import {
  contactDetailRows,
  contactSub,
  type Contact,
  type ContactLinkedItem,
} from "@homeup/core";

const DETAIL_ICON = { phone: Phone, email: Mail, office: MapPin } as const;

export function ContactSheet({
  open,
  onOpenChange,
  contact,
  linked,
  onEdit,
  onOpenItem,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact: Contact | null;
  linked: ContactLinkedItem[];
  onEdit: (c: Contact) => void;
  onOpenItem: (item: ContactLinkedItem) => void;
}) {
  if (!contact) return null;
  const sub = contactSub(contact);
  const details = contactDetailRows(contact);
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} className="pb-4">
      {/* The band: what this is, and Edit. */}
      <View className="flex-row items-center gap-3 border-b border-border bg-muted/50 px-4 pb-2 pt-1">
        <LeadingTile sectionId="contacts" Icon={ContactIcon} size="md" />
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className="text-sm font-semibold text-foreground"
          >
            Contact
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            Contacts
          </Text>
        </View>
        <Button
          variant="ghost"
          size="sm"
          onPress={() => onEdit(contact)}
          accessibilityLabel={`Edit ${contact.name}`}
        >
          <Text className="text-sm font-medium text-foreground">Edit</Text>
        </Button>
      </View>
      <BottomSheetScrollView contentContainerClassName="gap-4 px-4 pb-6 pt-4">
        <View>
          <Text className="font-heading text-[30px] leading-tight text-foreground">
            {contact.name}
          </Text>
          {!!sub && (
            <Text className="mt-0.5 text-sm text-muted-foreground">{sub}</Text>
          )}
        </View>

        {details.length > 0 && (
          <PropertyGroup>
            {details.map((d) => (
              <PropertyRow
                key={d.id}
                id={d.id}
                leading={<PropertyIcon Icon={DETAIL_ICON[d.id]} />}
                label={d.label}
                control={
                  d.href ? (
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`${d.label} ${d.value}`}
                      onPress={() => void Linking.openURL(d.href!)}
                      hitSlop={8}
                    >
                      <Text
                        numberOfLines={1}
                        className="text-body font-medium text-foreground underline"
                      >
                        {d.value}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text
                      numberOfLines={1}
                      className="text-body font-medium text-foreground"
                    >
                      {d.value}
                    </Text>
                  )
                }
              />
            ))}
          </PropertyGroup>
        )}

        {linked.length > 0 && (
          <PropertyGroup label="Linked">
            {linked.map((item) => (
              <ListItem
                key={item.linkId}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.title}`}
                onPress={() => onOpenItem(item)}
                className="items-center"
              >
                <ListItemLeading className="mt-0">
                  {item.glyph === "house" ? (
                    <LeadingTile sectionId="places" Icon={House} size="sm" />
                  ) : item.glyph === "car" ? (
                    <LeadingTile sectionId="cars" Icon={Car} size="sm" />
                  ) : item.glyph === "heart" ? (
                    <LeadingTile sectionId="health" Icon={HeartPulse} size="sm" />
                  ) : item.glyph === "shield" ? (
                    <LeadingTile
                      sectionId="insurance"
                      Icon={Shield}
                      size="sm"
                    />
                  ) : (
                    <LeadingTile hue="sun" Icon={Clock} size="sm" />
                  )}
                </ListItemLeading>
                <ListItemContent>
                  <ListItemTitle>{item.title}</ListItemTitle>
                </ListItemContent>
                <ListItemTrailing className="mt-0">
                  <Text
                    className="text-body text-muted-foreground"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {item.value}
                  </Text>
                </ListItemTrailing>
              </ListItem>
            ))}
          </PropertyGroup>
        )}

        {!!contact.notes && (
          <Text className="px-1 text-sm text-muted-foreground">
            {contact.notes}
          </Text>
        )}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
