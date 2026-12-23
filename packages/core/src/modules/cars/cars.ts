// Cars module (HOUP-873, pick assets B with Guy's reuse note): the household's
// cars.
//
// Guy (Dec 11): "connect to and reuse as much as possible. A mechanic is a
// contact, insurance is a doc with the expiry in the doc, a fuel cost is a
// real cost". A car keeps only its name and plate. Rego and warranty are
// Documents files with an expiry, the mechanic is a contact, fuel, rego and
// service are Costs lines, the oil check is a Care job and the policy is an
// Insurance policy, all assigned through the shared asset links (Places).
//
// The pure part of the module: the row type and the view helpers both apps'
// screens and the Assistant's tools use. Hooks are in use-cars.ts.
import type { RowMenu } from '../../row-actions';
import type { Document } from '../../types';
import { compareStrings } from '../../sort';
import { daysBetweenISO } from '../../date-utils';
import { careDue, careEveryLabel, type CareJob } from '../home-care/home-care';
import { ASSET_LINK_ROLE_LABEL, type LinkedCost } from '../../asset-links/asset-links';

export interface Car {
  id: string;
  group_id: string;
  name: string;
  /** The number plate ('ABC 123'), or null. */
  plate: string | null;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Jan 3", as the mock writes a day. */
export function carDayLabel(dateISO: string): string {
  return `${MONTHS[Number(dateISO.slice(5, 7)) - 1] ?? ''} ${Number(dateISO.slice(8, 10))}`;
}

/** "Mar 2025", for a date that has passed. */
function monthYearLabel(dateISO: string): string {
  return `${MONTHS[Number(dateISO.slice(5, 7)) - 1] ?? ''} ${dateISO.slice(0, 4)}`;
}

/** Cars in the household's order, then by name. */
export function sortCars(rows: readonly Car[]): Car[] {
  return rows.slice().sort((a, b) => a.sort_order - b.sort_order || compareStrings(a.name, b.name));
}

/** A car's name as typed, or null when blank. */
export function carName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, ' ');
  return name || null;
}

/** A plate in capitals with single spaces ("abc  123" to "ABC 123"), or null when blank. */
export function carPlate(input: string | null | undefined): string | null {
  const plate = (input ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  return plate || null;
}

type DatedFile = Pick<Document, 'id' | 'title' | 'expiry_date'>;

/**
 * The file a car fact reads its date from: a linked file with an expiry whose
 * name matches (rego, warranty). Of several, the one that ends last.
 */
export function carFile(files: readonly DatedFile[], kind: 'rego' | 'warranty'): { id: string; title: string; expiry: string } | null {
  // Letters can't touch the word ("Oregon"), but _ - digits can ("car_rego_2027", a file name).
  const rego = /(?:^|[^a-z])(regos?|registrations?)(?:[^a-z]|$)/i;
  const warranty = /(?:^|[^a-z])warrant(?:y|ies)(?:[^a-z]|$)/i;
  // "Warranty registration card" is the warranty's, not the rego's.
  const matches = (title: string) => (kind === 'rego' ? rego.test(title) && !warranty.test(title) : warranty.test(title));
  const dated = files.filter((f): f is DatedFile & { expiry_date: string } => !!f.expiry_date && matches(f.title ?? ''));
  if (!dated.length) return null;
  const best = dated.reduce((a, b) => (b.expiry_date > a.expiry_date ? b : a));
  return { id: best.id, title: best.title ?? '', expiry: best.expiry_date };
}

/** The car's service job: a linked care job named like a service, else none. */
export function carServiceJob<T extends Pick<CareJob, 'title'>>(jobs: readonly T[]): T | null {
  return jobs.find((j) => /service/i.test(j.title)) ?? null;
}

/** "in 23 days", "tomorrow", "today", "3 days ago". */
export function carDaysLabel(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days > 1) return `in ${days} days`;
  return days === -1 ? 'yesterday' : `${-days} days ago`;
}

export interface CarHero {
  /** "Rego in 23 days", or null with nothing dated linked yet. */
  value: string | null;
  /** "Mazda CX-5 · ABC 123 · renews Jan 3". */
  line: string;
}

/**
 * The Hero (Hearth H1), as the mock: the next date the car has. A linked
 * rego always leads (the mock leads with it; one that ran out is the most
 * urgent thing to say), then a warranty still ahead, then the next care job. Every date comes from a linked file or job.
 */
export function carHero(input: {
  car: Pick<Car, 'name' | 'plate'>;
  rego: { expiry: string } | null;
  warranty: { expiry: string } | null;
  careJobs: readonly Pick<CareJob, 'title' | 'next_due'>[];
  today: string;
}): CarHero {
  const who = [input.car.name, input.car.plate].filter(Boolean).join(' · ');
  const line = (tail: string) => `${who} · ${tail}`;
  const { rego, warranty, today } = input;
  if (rego) {
    const days = daysBetweenISO(today, rego.expiry);
    return days >= 0
      ? { value: `Rego ${carDaysLabel(days)}`, line: line(`renews ${carDayLabel(rego.expiry)}`) }
      : { value: 'Rego ran out', line: line(`ran out ${carDayLabel(rego.expiry)}`) };
  }
  if (warranty && warranty.expiry >= today) {
    return { value: `Warranty ends ${carDaysLabel(daysBetweenISO(today, warranty.expiry))}`, line: line(`ends ${carDayLabel(warranty.expiry)}`) };
  }
  const next = input.careJobs.filter((j) => j.next_due).sort((a, b) => compareStrings(a.next_due, b.next_due))[0];
  if (next?.next_due) {
    return { value: `${next.title} ${carDaysLabel(daysBetweenISO(today, next.next_due))}`, line: line(`due ${carDayLabel(next.next_due)}`) };
  }
  return { value: null, line: who };
}

export type CarFactId = 'rego' | 'warranty' | 'service';

export interface CarFact {
  id: CarFactId;
  label: string;
  /** The value, or null when nothing is linked yet (the row says how to add one). */
  value: string | null;
}

/** The facts card, in the mock's order: Rego, Warranty, Service. Each value comes from a linked file or care job. */
export function carFacts(input: {
  rego: { expiry: string } | null;
  warranty: { expiry: string } | null;
  service: Pick<CareJob, 'every_n' | 'every_unit' | 'season_month'> | null;
  today: string;
}): CarFact[] {
  const { rego, warranty, service, today } = input;
  const every = service ? careEveryLabel(service, false) : null;
  return [
    { id: 'rego', label: 'Rego', value: rego ? (rego.expiry < today ? `Ran out ${carDayLabel(rego.expiry)}` : carDayLabel(rego.expiry)) : null },
    { id: 'warranty', label: 'Warranty', value: warranty ? (warranty.expiry < today ? `Ended ${monthYearLabel(warranty.expiry)}` : `Ends ${carDayLabel(warranty.expiry)}`) : null },
    { id: 'service', label: 'Service', value: every ? every.charAt(0).toUpperCase() + every.slice(1) : null },
  ];
}

/** A linked care job's row value: when it is next due ("4 days", "Today"). */
export function carCareDue(job: Pick<CareJob, 'next_due' | 'season_month'>, today: string): string | null {
  if (!job.next_due) return null;
  const days = daysBetweenISO(today, job.next_due);
  if (days > 1 && days < 7) return `${days} days`;
  return careDue(job, today)?.text ?? null;
}

/** The Cars list's Hero (Hearth H1): how many cars. */
export function carsLede(items: readonly Car[]): { value: number; label: string; caption: string } {
  return {
    value: items.length,
    label: items.length === 1 ? 'car' : 'cars',
    caption: items.length ? items.map((c) => c.plate).filter(Boolean).join(' · ') || 'Rego, papers and costs' : 'Nothing here yet',
  };
}

/** The row's second line: the plate. */
export function carMeta(car: Pick<Car, 'plate'>): string | null {
  return car.plate;
}

export interface CarRowHandlers {
  onOpen?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

/**
 * The row's menu (Hearth §13.7): web draws it on a right-click
 * (useRowContextMenu), the phone on a long press (useRowMenuSheet).
 */
export function carRowMenu(car: Car, h: CarRowHandlers): RowMenu {
  return {
    title: car.name,
    kind: 'Car',
    actions: [
      h.onOpen && { id: 'open', label: 'Open', group: 'open', icon: 'open', run: h.onOpen },
      h.onEdit && { id: 'edit', label: 'Edit', group: 'edit', icon: 'edit', run: h.onEdit },
      h.onDelete && { id: 'delete', label: 'Delete', group: 'danger', icon: 'delete', run: h.onDelete },
    ],
  };
}

/**
 * The Cost lines row on a car, as its mock: the first line with its amount
 * a month, then the rest by what they are for ("Fuel A$162 a month, rego,
 * service"). Lines past their end date come last and carry no amount.
 */
export function carCostsValue(rows: readonly LinkedCost[], money: (minor: number) => string): string | null {
  if (!rows.length) return null;
  const ordered = [...rows].sort((a, b) => Number(a.ended) - Number(b.ended));
  return ordered
    .map((c, i) => {
      const name = c.role ? ASSET_LINK_ROLE_LABEL[c.role] : c.item.name;
      if (i === 0) return c.ended ? name : `${name} ${money(c.monthly)} a month`;
      return c.role ? name.toLowerCase() : name;
    })
    .join(', ');
}

/** What to do about a car's fact that is still empty. */
export const CAR_FACT_EMPTY = {
  rego: 'Link a rego paper with an end date',
  warranty: 'Link a warranty with an end date',
  service: 'Assign a service care job',
} as const;
