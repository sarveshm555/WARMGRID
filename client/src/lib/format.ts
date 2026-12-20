import type {
  DeliveryStatus,
  PriorityClass,
  RequirementStatus,
  SupplyCategory,
  UrgencyLevel,
  UserRole,
} from '../types';

export const SUPPLY_CATEGORIES: Array<{
  value: SupplyCategory;
  label: string;
}> = [
  { value: 'BLANKETS', label: 'Thermal Blankets' },
  { value: 'JACKETS', label: 'Winter Jackets' },
  { value: 'THERMALS', label: 'Thermal Innerwear' },
  { value: 'SLEEPING_BAGS', label: 'Sleeping Bags' },
  { value: 'GLOVES_CAPS', label: 'Gloves & Beanies' },
  { value: 'HEATERS', label: 'Room Heaters' },
  { value: 'HYGIENE_KITS', label: 'Winter Hygiene Kits' },
];

export function formatCategory(cat: SupplyCategory | string): string {
  return (
    SUPPLY_CATEGORIES.find((c) => c.value === cat)?.label ??
    cat.replace(/_/g, ' ')
  );
}

export function formatRole(role: UserRole | string): string {
  switch (role) {
    case 'ADMIN':
      return 'Administrator';
    case 'SHELTER_COORDINATOR':
      return 'Shelter Coordinator';
    case 'COLLECTION_MANAGER':
      return 'Collection Manager';
    case 'VOLUNTEER':
      return 'Volunteer';
    default:
      return role;
  }
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function urgencyBadgeTone(
  urgency: UrgencyLevel
): 'red' | 'amber' | 'blue' | 'slate' {
  switch (urgency) {
    case 'CRITICAL':
      return 'red';
    case 'HIGH':
      return 'amber';
    case 'MEDIUM':
      return 'blue';
    case 'LOW':
      return 'slate';
  }
}

export function statusBadgeTone(
  status: RequirementStatus | DeliveryStatus | PriorityClass | string
): 'emerald' | 'blue' | 'amber' | 'red' | 'slate' | 'purple' {
  switch (status) {
    case 'FULFILLED':
    case 'ACKNOWLEDGED':
    case 'DELIVERED':
    case 'CONSUMED':
    case 'ADEQUATE':
      return 'emerald';
    case 'ALLOCATED':
    case 'ASSIGNED':
    case 'PICKED_UP':
    case 'IN_TRANSIT':
    case 'P2_HIGH':
      return 'blue';
    case 'PARTIALLY_ALLOCATED':
    case 'AVAILABLE':
    case 'ELEVATED':
    case 'P3_STANDARD':
      return 'amber';
    case 'CRITICAL':
    case 'SEVERE':
    case 'P1_IMMEDIATE':
    case 'CANCELLED':
      return 'red';
    case 'OPEN':
      return 'purple';
    default:
      return 'slate';
  }
}
