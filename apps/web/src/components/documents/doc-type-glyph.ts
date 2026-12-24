// The picture of each document type, on its row's leading tile, the file card,
// the preview, a tidy and the Assistant's cards. Twin of the other app's
// doc-type-glyph.ts, since each app has its own icon components.
import {
  BookOpen,
  Car,
  FileText,
  HeartPulse,
  IdCard,
  Image as ImageIcon,
  Key,
  Landmark,
  Receipt,
  Shield,
  ShieldCheck,
  Signature,
  Wrench,
  type IconComponent,
} from '@/components/ui/icons';

export const DOC_TYPE_GLYPH: Record<string, IconComponent> = {
  invoice: FileText,
  receipt: Receipt,
  warranty: ShieldCheck,
  manual: BookOpen,
  contract: Signature,
  photo: ImageIcon,
  id_personal: IdCard,
  insurance: Shield,
  lease_contract: Key,
  tax_financial: Landmark,
  medical: HeartPulse,
  vehicle: Car,
  appliance_manual: Wrench,
  bill: Receipt,
  other: FileText,
};
