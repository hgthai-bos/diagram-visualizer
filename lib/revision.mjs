export const revisionName = /^\d{8}$/;
export class RevisionConflict extends Error {
  constructor() {
    super("A newer revision is saved. Read or reload the latest scene before applying changes.");
  }
}

export function nextVersion(current) {
  const version = String(current + 1).padStart(8, "0");
  if (!revisionName.test(version)) throw new Error("The scene has reached its revision limit.");
  return version;
}
