/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { MakerDMG } from '@electron-forge/maker-dmg';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { copyFileSync, existsSync, readFileSync, writeFile } from 'node:fs';
import { releaseDownloadUrl } from './src/release-feed';
import { createRequire } from 'node:module';
import { arch } from 'node:os';
import { dirname, join } from 'node:path';

import type { ForgeConfig } from '@electron-forge/shared-types';
import type { MakerSquirrelConfig } from '@electron-forge/maker-squirrel';

const { version } = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'));


const sign = windowsSign();
const notarize = !process.env.SKIP_SIGN && process.env.APPLE_ID && process.env.APPLE_PASSWORD && process.env.APPLE_TEAM_ID
  ? { appleId: process.env.APPLE_ID, appleIdPassword: process.env.APPLE_PASSWORD, teamId: process.env.APPLE_TEAM_ID }
  : undefined;

const config: ForgeConfig = {
  packagerConfig: {
    name: 'Whirlpool Studio',
    appBundleId: 'com.moonyardlabs.whirlpool-studio',
    appCategoryType: 'public.app-category.video',
    appVersion: version,
    icon: './assets/icon',
    win32metadata: {
      CompanyName: 'Moonyard Labs',
      ProductName: 'Whirlpool Studio',
      FileDescription: 'Whirlpool Studio',
      'application-manifest': join(__dirname, 'assets', 'app.manifest'),
    },
    protocols: [{ name: 'Diffusion Studio integration', schemes: ['diffusion'] }],
    prune: false,
    ignore: (path) =>
      path !== '' &&
      path !== '/package.json' &&
      path !== '/dist' &&
      !path.startsWith('/dist/') &&
      path !== '/web' &&
      !path.startsWith('/web/'),
    // Staged by scripts/stage-{cli,runtime,docs}.mjs; end up at
    // Contents/Resources/{cli,runtime,docs}.
    extraResource: ['./cli', './runtime', './docs'],
    osxSign: process.env.SKIP_SIGN ? undefined : {},
    osxNotarize: notarize,
    windowsSign: sign,
    afterCopy: [(buildPath, _version, platform, _arch, done) => {
      // Set only on builds using the real release signing configuration.
      if ((platform === 'darwin' && notarize) || (platform === 'win32' && sign)) {
        writeFile(join(buildPath, 'dist', 'signed-updates'), '', done);
      } else {
        done();
      }
    }],
  },
  makers: [
    new MakerZIP(notarize ? { macUpdateManifestBaseUrl: releaseDownloadUrl(version) } : {}, ['darwin']),
    new MakerSquirrel({
      name: 'WhirlpoolStudio',
      authors: 'Moonyard Labs',
      description: 'Whirlpool Studio desktop editor companion',
      exe: 'Whirlpool Studio.exe',
      setupExe: `Whirlpool-Studio-${process.arch}-Setup.exe`,
      setupIcon: './assets/icon.ico',
      loadingGif: './assets/install-spinner.gif',
      // Shown by Add/Remove Programs; Squirrel only takes a URL.
      iconUrl: 'https://raw.githubusercontent.com/Moonyard-Labs/whirlpool-studio/main/apps/desktop/assets/icon.ico',
      noMsi: true,
      windowsSign: sign,
    }),
    new MakerDMG({
      name: `Whirlpool-Studio-${process.arch}`,
      icon: './assets/icon.icns',
      // Dark, on-brand window; @2x sibling is picked up automatically for retina.
      background: './assets/dmg-background.png',
      iconSize: 120,
      additionalDMGOptions: {
        'background-color': '#1c1c1c',
        window: { size: { width: 658, height: 498 } },
      },
      contents: (opts) => [
        { x: 188, y: 217, type: 'file', path: opts.appPath },
        { x: 470, y: 217, type: 'link', path: '/Applications' },
      ],
    }),
  ],
  hooks: {
    prePackage: async () => {
      if (process.platform === 'win32' && !process.env.SKIP_SIGN && !sign) {
        throw new Error(
          'Windows signing needs WINDOWS_SIGNTOOL_PATH, WINDOWS_SIGN_DLIB and WINDOWS_SIGN_METADATA; set SKIP_SIGN=1 for an unsigned build.',
        );
      }
    },
    preMake: async () => ensure7zip(),
  },
};



function windowsSign() {
  if (process.platform !== 'win32' || process.env.SKIP_SIGN) {
    return undefined;
  }

  const {
    WINDOWS_SIGNTOOL_PATH: signToolPath,
    WINDOWS_SIGN_DLIB: dlib,
    WINDOWS_SIGN_METADATA: metadata
  } = process.env;

  if (!signToolPath || !dlib || !metadata) {
    return undefined;
  }

  return {
    signToolPath,
    automaticallySelectCertificate: false,
    signWithParams: ['/dlib', dlib, '/dmdf', metadata],
    timestampServer: 'http://timestamp.acs.microsoft.com',
    hashes: ['sha256'],
  } as unknown as MakerSquirrelConfig;
}

function ensure7zip() {
  if (process.platform !== 'win32') return;
  const require = createRequire(__filename);
  const winstaller = require.resolve('electron-winstaller/package.json', {
    paths: [dirname(require.resolve('@electron-forge/maker-squirrel/package.json'))],
  });
  const vendor = join(dirname(winstaller), 'vendor');
  for (const ext of ['exe', 'dll']) {
    const target = join(vendor, `7z.${ext}`);
    if (!existsSync(target)) copyFileSync(join(vendor, `7z-${arch()}.${ext}`), target);
  }
}

export default config;
