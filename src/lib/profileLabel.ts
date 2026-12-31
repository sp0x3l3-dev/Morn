import type { Profile } from "./auth"

// Keep the launcher alias separate from the Java name used for game sessions.
const ownerId = "ee9f25a8-443d-46ab-893e-7906168659fe"
const compactOwnerId = ownerId.replaceAll("-", "")

export function isMornOwner(id: string): boolean {
  const key = id.toLowerCase()
  return key === ownerId || key === compactOwnerId
}

export function profileLabel(profile: Pick<Profile, "id" | "name">): string {
  return isMornOwner(profile.id) ? "Sp0x3I" : profile.name
}
