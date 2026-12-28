import offers from "../../companion/emote-shop.json"

export const paidEmotes = offers
export function ownsEmote(id:number,unlocks=0) {
  const index=paidEmotes.findIndex(offer=>offer.id===id)
  return index>=0 && (unlocks & (1<<index))!==0
}
