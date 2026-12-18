/** Autók betűrendben név szerint (magyar ábécé, a számokat is helyesen: "Transit 2" < "Transit 10"). Minden autóválasztó ezt használja. */
export function sortVehiclesByName<T extends { name?: string; plates?: string }>(list: T[]): T[] {
  return [...list].sort(
    (a, b) =>
      (a.name || "").localeCompare(b.name || "", "hu", { numeric: true, sensitivity: "base" }) ||
      (a.plates || "").localeCompare(b.plates || "", "hu", { numeric: true, sensitivity: "base" })
  );
}
