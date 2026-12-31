import type { CloakCollection, CreatorBalance, CustomCloak, LiveItem } from "./engine"

// Keep the profile's official cape independent of the local Companion overlay.
export type CapePreview = { source: "minecraft" | "morn"; id: string }

export function localCapes(collection: CloakCollection | undefined, reward: CreatorBalance | undefined,
  creatorImage: string, catalog: LiveItem[] = []) {
  const items: CustomCloak[] = [...(collection?.items ?? [])]
  if (reward?.owned) items.push({ id: reward.id, name: "VidavAFK × Morn", image: creatorImage })
  // An equipped live cape can also be taken off here. Unclaimed catalog items
  // and pets don't belong in the profile's owned cape count.
  const live = collection?.liveCape && catalog.find(i => !i.model && i.id === collection.liveCape)
  if (live && !items.some(c => c.id === live.id)) items.push(live)
  const activeId = collection?.creatorEquipped && reward?.owned ? reward.id
    : collection?.equipped ?? collection?.liveCape
  return { items, worn: items.find(c => c.id === activeId) }
}
