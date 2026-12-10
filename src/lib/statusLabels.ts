import type { AppointmentStatus, MembershipStatus } from "./api";

const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  SCHEDULED: "Upcoming",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  NO_SHOW: "Missed",
  CANCELLED: "Cancelled",
};

const MEMBERSHIP_STATUS_LABELS: Record<MembershipStatus, string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

/** Converts backend appointment status enums into user-friendly UI labels. */
export function getAppointmentStatusLabel(status: string): string {
  return (
    APPOINTMENT_STATUS_LABELS[status as AppointmentStatus] ??
    status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Converts backend membership status enums into user-friendly UI labels. */
export function getMembershipStatusLabel(status: string): string {
  return (
    MEMBERSHIP_STATUS_LABELS[status as MembershipStatus] ??
    status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}
