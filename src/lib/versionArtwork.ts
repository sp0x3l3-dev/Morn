// Original Morn artwork, bundled offline with the launcher.
// The themes are visual identities, not official artwork or feature announcements.
import cherry from "../art/launcher-scene-0.webp"
import crystal from "../art/launcher-scene-1.webp"
import canyon from "../art/launcher-scene-2.webp"
import winter from "../art/launcher-scene-3.webp"
import jungle from "../art/launcher-scene-4.webp"
import volcanic from "../art/launcher-scene-5.webp"

export const versionArtwork = [cherry, crystal, canyon, winter, jungle, volcanic] as const

export function artworkIndex(version = ""): number {
  const value = version.trim().toLowerCase()
  // Snapshot art also works for older weekly and newer named snapshot IDs.
  if (/^\d{2}w\d{2}[a-z]$|snapshot|pre-?release|(?:^|[-_])rc\d/.test(value)) return 3
  const [major, minor, patch] = value.split(".").map(Number)
  if (major !== undefined && major >= 26) {
    if (minor === 1) return patch === 1 ? 2 : patch === 2 ? 3 : 1
    if (minor === 2) return 4
    if (minor !== undefined && minor >= 3) return 5
  }
  if (major === 1) {
    if (minor === 16) return 5
    if (minor === 17 || minor === 18) return 1
    if (minor === 19) return 4
    if (minor === 13) return 3
    if (minor !== undefined && minor <= 12) return 2
  }
  return 0
}

export function artworkForVersion(version: string): string {
  return versionArtwork[artworkIndex(version)] ?? versionArtwork[0]
}

// Only release identifiers may resolve to public official article previews.
export function releaseArtworkKind(version: string):`release-${string}` | undefined {
  return /^\d{1,4}\.\d{1,4}(?:\.\d{1,4})?$/.test(version) ? `release-${version}` : undefined
}
