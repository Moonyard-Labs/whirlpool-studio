# Whirlpool beta releases

[GitHub Releases](https://github.com/Moonyard-Labs/whirlpool-studio/releases) is the only update source. A numeric `vX.Y.Z` tag is a GitHub **prerelease** on this beta train. Keep the package versions numeric for Squirrel and macOS, and bump them monotonically.

## Cut a release

On a clean checkout of the intended source, run `npm run release -- X.Y.Z` (or `npm run release -- patch`), then push the version commit and its tag to `origin`. The release workflow builds the Apple Silicon DMG and Windows x64 installer, uploads both to a draft, then publishes it as a prerelease. It will not overwrite a published release. Optional version-specific notes go in `docs/releases/vX.Y.Z.md`.

The browser workspace is distributed as source; update that checkout to the desired tag and run `npm ci && npm run studio` again. The installers are for the Electron timeline/export companion, not the browser workspace. This companion still uses the upstream editor integrations documented in the README.

## Desktop updater

The installed companion checks the public GitHub Releases API at startup and every 15 minutes. It picks the newest matching version with a complete installer for the current platform, ignores drafts and downgrades, and delays the prompt until the editor is visible. An unsigned build (or one offered an unsigned release) opens the release page rather than installing code. Development launches do not auto-update.

For native auto-install, set the GitHub Actions repository variable `WHIRLPOOL_SIGN_RELEASES` to `true` **after** configuring both platforms:

- **macOS:** `MACOS_CERT_P12` (base64 Developer ID Application certificate and key), `MACOS_CERT_PASSWORD`, `APPLE_ID`, `APPLE_PASSWORD` (app-specific password) and `APPLE_TEAM_ID` secrets. Releases include the notarized app ZIP and its `RELEASES.json`.
- **Windows:** `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` secrets and `ARTIFACT_SIGNING_ENDPOINT`, `ARTIFACT_SIGNING_ACCOUNT`, `ARTIFACT_SIGNING_PROFILE` variables. Azure OIDC must trust the `release` GitHub environment and the identity must be allowed to use the signing profile. Releases include the Squirrel `RELEASES` manifest and full `.nupkg`.

Testers on an unsigned beta must install the first signed build by hand. To verify native updating, install a signed beta on each platform, publish a higher signed version using the same signing identities, then verify that the older app offers a restart and relaunches into the new version. Keep the repository and release assets public; no token is embedded in the app.
