/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export const RELEASES_REPO = "Moonyard-Labs/whirlpool-studio";
const repoUrl = `https://github.com/${RELEASES_REPO}`;
export const releasesApi = `https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=30`;
export const releaseDownloadUrl = (version: string) => `${repoUrl}/releases/download/v${version}`;

const targets: Record<string, { installer: string; manifest: string; payload: (version: string) => string }> = {
  "darwin-arm64": {
    installer: "Whirlpool-Studio-arm64.dmg",
    manifest: "RELEASES.json",
    payload: (version) => `Whirlpool-Studio-darwin-arm64-${version}.zip`,
  },
  "win32-x64": {
    installer: "Whirlpool-Studio-x64-Setup.exe",
    manifest: "RELEASES",
    payload: (version) => `WhirlpoolStudio-${version}-full.nupkg`,
  },
};

function versionParts(version: string) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return null;
  const parts = version.split(".").map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function newer(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

export function selectUpdate(releases: unknown, current: string, platform: string, arch: string) {
  const target = targets[`${platform}-${arch}`];
  let highest = versionParts(current);
  if (!target || !highest || !Array.isArray(releases)) return null;

  let result = null;
  for (const release of releases) {
    if (release?.draft !== false || typeof release.tag_name !== "string" || !release.tag_name.startsWith("v") || !Array.isArray(release.assets)) continue;
    const version = release.tag_name.slice(1);
    const parts = versionParts(version);
    if (!parts || !newer(parts, highest)) continue;
    const names = new Set<string>();
    for (const asset of release.assets) {
      if (asset?.state === "uploaded" && typeof asset.name === "string") names.add(asset.name);
    }
    if (!names.has(target.installer)) continue;
    highest = parts;
    const hasFeed = names.has(target.manifest) && names.has(target.payload(version));
    const base = releaseDownloadUrl(version);
    result = {
      version,
      releaseUrl: `${repoUrl}/releases/tag/v${version}`,
      feedUrl: hasFeed ? (platform === "darwin" ? `${base}/${target.manifest}` : base) : null,
    };
  }
  return result;
}
