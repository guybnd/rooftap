// The one add button a screen's head carries: a filled "+ Add" (cynical
// review, Dec 5: Costs had a bare plus, Groceries "+ Add", Checklists "New").
// Hearth H5: it is the screen's one accent fill. Web twin:
// apps/web/src/components/ui/add-button.tsx.
import * as React from 'react';
import { Plus } from 'lucide-react-native';
import { Button } from './button';
import { Text } from './text';

export function AddButton({ onPress, label = 'Add', accessibilityLabel }: { onPress: () => void; label?: string; accessibilityLabel?: string }) {
  return (
    <Button size="sm" onPress={onPress} accessibilityLabel={accessibilityLabel ?? label}>
      <Plus size={14} className="text-primary-foreground" />
      <Text className="text-sm font-medium text-primary-foreground">{label}</Text>
    </Button>
  );
}
