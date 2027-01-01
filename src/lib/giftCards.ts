export const cardOptions = {
  art: ["present", "coin", "heart", "star", "crown", "rocket", "gem", "cake"],
  effect: ["fireworks", "confetti", "snow", "stars", "coins", "none"],
  motion: ["pop", "bounce", "float", "spin", "still"],
  font: ["bold", "arcade", "classic"],
  border: ["simple", "neon", "ticket", "double"],
  speed: ["slow", "normal", "fast"],
} as const
export type CardDesign = {
  [K in keyof typeof cardOptions]: typeof cardOptions[K][number]
} & { title: string; message: string; sender: string; background: string; accent: string }
export type EventGift = { design: CardDesign; coins: number }

export const palettes = [
  ["Midnight", "#281346", "#ffce59"], ["Candy", "#6c143d", "#ff87be"],
  ["Aurora", "#004350", "#52ffca"], ["Glacier", "#123a70", "#a9eaff"],
  ["Volcano", "#541a22", "#ff7946"], ["Orchid", "#472378", "#efa8ff"],
  ["Forest", "#143e35", "#c2fa72"], ["Ocean", "#122e6c", "#5fcfff"],
  ["Eclipse", "#16161c", "#eeeeff"], ["Cherry", "#4f1527", "#ff516b"],
  ["Sunset", "#772e62", "#ffaf73"], ["Royal", "#272568", "#c4b6ff"],
] as const

export const newYear: CardDesign = {
  title: "Happy New Year!", message: "Welcome to 2027, {player}!", sender: "Morn",
  background: "#281346", accent: "#ffce59", art: "present", effect: "fireworks",
  font: "bold", border: "neon", motion: "pop", speed: "normal",
}
function preset(index: number, patch: Partial<CardDesign>): CardDesign {
  const [, background, accent] = palettes[index]!
  return { ...newYear, background, accent, ...patch }
}
export const templates: Record<string, CardDesign> = {
  "New Year": newYear,
  "Thank you": preset(1, { title: "Thanks for playing!", message: "You make Morn special, {player}.", art: "heart", effect: "stars", motion: "float", speed: "slow" }),
  "Launch day": preset(7, { title: "Liftoff!", message: "Explore something new today, {player}.", art: "rocket", effect: "stars", motion: "bounce", font: "arcade" }),
  "Coin shower": preset(4, { title: "Bonus coins!", message: "Your next unlock is closer, {player}.", art: "coin", effect: "coins", motion: "spin", border: "ticket" }),
  "Milestone": preset(11, { title: "We did it!", message: "Thanks for being part of the journey.", art: "crown", effect: "confetti", border: "double", font: "classic" }),
  "Winter": preset(3, { title: "A winter gift", message: "Stay cosy, {player}!", art: "star", effect: "snow", motion: "float", speed: "slow", font: "classic" }),
  "Birthday": preset(10, { title: "Party time!", message: "Celebrate with us, {player}!", art: "cake", effect: "confetti", motion: "bounce", border: "ticket" }),
  "Treasure": preset(2, { title: "Rare drop!", message: "Look what you found, {player}.", art: "gem", effect: "stars", font: "arcade", motion: "spin" }),
  "Just coins": preset(8, { title: "A gift from Morn", message: "", art: "coin", effect: "none", motion: "still", border: "simple" }),
}
export function cardText(text: string, name: string) {
  return text.replaceAll("{player}", () => name)
}
export function validCard(card: CardDesign) {
  return !!card.title.trim() && card.title.length <= 36 && card.message.length <= 120 &&
    card.sender.length <= 24 && [card.title, card.message, card.sender].every(s => !/[\x00-\x1f\x7f-\x9f]/.test(s)) &&
    [card.background, card.accent].every(c => /^#[0-9a-f]{6}$/i.test(c))
}
