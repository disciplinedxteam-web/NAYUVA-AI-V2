/** Page-lifetime state only: never browser storage or a persisted care record. */
export function createAppointmentDismissals() {
  const profiles = new Set<string>();
  return {
    has: (profileId: string) => profiles.has(profileId),
    dismiss: (profileId: string) => { profiles.add(profileId); },
  };
}

// Reads/writes happen only in browser effects and event handlers, not during SSR.
export const appointmentDismissals = createAppointmentDismissals();