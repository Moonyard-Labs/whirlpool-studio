import { describe, expect, it } from "vitest";
import { releaseDownloadUrl, selectUpdate } from "./release-feed";

const mac = "Whirlpool-Studio-arm64.dmg";
const win = "Whirlpool-Studio-x64-Setup.exe";
const release = (tag_name: string, names: string[], draft = false) => ({
  tag_name, draft, prerelease: true,
  assets: names.map((name) => ({ name, state: "uploaded" })),
});

describe("GitHub beta update selection", () => {
  it("selects the highest installable newer beta regardless of API order", () => {
    const data = [
      release("v0.220.0", [win]),
      release("v0.230.0", [mac], true),
      release("v0.216.0", [mac]),
      release("v0.219.0", [mac]),
      release("v0.219.1", [mac]),
      release("v0.218.0", [mac]),
    ];
    expect(selectUpdate(data, "0.217.0", "darwin", "arm64")).toMatchObject({ version: "0.219.1", feedUrl: null });
  });

  it("requires the manifest and matching payload for the native feed", () => {
    const data = [release("v0.218.0", [mac, "RELEASES.json", "Whirlpool-Studio-darwin-arm64-0.218.0.zip", win, "RELEASES", "WhirlpoolStudio-0.218.0-full.nupkg"])];
    expect(selectUpdate(data, "0.217.0", "darwin", "arm64")?.feedUrl).toBe(releaseDownloadUrl("0.218.0") + "/RELEASES.json");
    expect(selectUpdate(data, "0.217.0", "win32", "x64")?.feedUrl).toBe(releaseDownloadUrl("0.218.0"));
    const incomplete = [release("v0.218.0", [win, "RELEASES", "WhirlpoolStudio-0.217.0-full.nupkg"])];
    expect(selectUpdate(incomplete, "0.217.0", "win32", "x64")?.feedUrl).toBeNull();
  });

  it("ignores unsupported builds, incomplete releases and invalid tags", () => {
    const data = [release("v0.218.0", [mac])];
    expect(selectUpdate(data, "0.217.0", "darwin", "x64")).toBeNull();
    expect(selectUpdate(data, "0.218.0", "darwin", "arm64")).toBeNull();
    expect(selectUpdate([release("v0.218.0/other", [mac]), null], "0.217.0", "darwin", "arm64")).toBeNull();
    expect(selectUpdate([{ ...data[0], assets: [{ name: mac, state: "new" }] }], "0.217.0", "darwin", "arm64")).toBeNull();
  });
});
