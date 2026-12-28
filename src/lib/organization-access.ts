export function organizationActive(
  org: { accessEnabled: boolean; activeUntil: Date | null } | null,
  now = new Date(),
) {
  return (
    !!org && org.accessEnabled && (!org.activeUntil || org.activeUntil > now)
  );
}
