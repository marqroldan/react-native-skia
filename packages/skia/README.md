# React Native Skia

[![CI](https://github.com/wcandillon/react-native-skia/actions/workflows/ci.yml/badge.svg)](https://github.com/wcandillon/react-native-skia/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/react-native-skia.svg?style=flat)](https://www.npmjs.com/package/react-native-skia)

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="https://firebasestorage.googleapis.com/v0/b/start-react-native.appspot.com/o/skia.png?alt=media&token=875765bb-4898-4ffc-a8db-b6b777657373">
    <img alt="React Native Skia Logo" src="https://firebasestorage.googleapis.com/v0/b/start-react-native.appspot.com/o/skia.png?alt=media&token=875765bb-4898-4ffc-a8db-b6b777657373" width="450">
  </picture>
</div>

React Native Skia bring Skia, the rendering engine behind Google Chrome to React Native to React Native.

We use Graphite, Skia’s new GPU backend built on WebGPU (Dawn). It plugs directly into [React Native WebGPU](https://wcandillon.dev/article/hello-graphite-webgpu), so 2D drawings, 3D scenes, and machine learning models share the same GPU device and the same canvas, at zero cost. The result is a unified GPU runtime for React Native.  See [Documentation](https://wcandillon.github.io/react-native-skia/).

React Native Skia has been downloaded more than 60 millions times on npm. And today, it powers the user-experiences of some of the top apps on the App Store and Google Play, including several that have won awards from Apple, Google, and Expo.

## Platinum Sponsors

<div align="center">
  <a href="https://expo.dev/" target="_blank" rel="sponsored">
    <img width="80" height="80" alt="Expo" src="https://firebasestorage.googleapis.com/v0/b/start-react-native.appspot.com/o/expo.png?alt=media&token=6e688636-6a41-4d6a-b3ad-ec8ae1308b00" />
  </a>
</div>

## Gold Sponsors

<div align="center">
  <a href="https://hark.com/" target="_blank" rel="sponsored">
    <img width="80" height="80" alt="Hark" src="https://firebasestorage.googleapis.com/v0/b/start-react-native.appspot.com/o/hark.png?alt=media&token=936e04d3-2cdb-4350-bbc6-13c99bc135f3" />
  </a>
</div>

## Getting Started

```sh
yarn add react-native-skia
```

[Installation instructions](https://wcandillon.github.io/react-native-skia/docs/getting-started/installation/)

## v3 and v2

React Native Skia v3 renders with [Graphite](https://skia.org/docs/user/graphite/), Skia's new GPU backend. It runs on Metal on Apple platforms and on Vulkan on Android.

| | v3 | v2 |
|:--|:--|:--|
| npm | `react-native-skia` | `react-native-skia@2` |
| Skia backend | Graphite (Vulkan/Metal) | Ganesh (OpenGL/Metal) |
| Architecture | multi-threaded | single-threaded |
| Platforms | iOS, Android, macOS, Mac Catalyst, tvOS, Web | iOS, Android, macOS, Mac Catalyst, tvOS, Android TV, Web |
| Branch | [`main`](https://github.com/wcandillon/react-native-skia/tree/main) | [`2.x`](https://github.com/wcandillon/react-native-skia/tree/2.x) |
| Documentation | [wcandillon.github.io/react-native-skia](https://wcandillon.github.io/react-native-skia/) | [wcandillon.github.io/react-native-skia/v2](https://wcandillon.github.io/react-native-skia/v2/) |

v2 is still maintained. To upgrade from v2 or from `@shopify/react-native-skia`, follow the [migration guide](https://wcandillon.github.io/react-native-skia/docs/getting-started/migration).

## WebGPU

Graphite runs on Dawn, Google's WebGPU implementation.
With [React Native WebGPU](https://github.com/wcandillon/react-native-webgpu) installed alongside it, Skia and WebGPU share the same GPU device and can exchange textures without any copy. This also works with three.js.
See the [WebGPU documentation](https://wcandillon.github.io/react-native-skia/docs/webgpu).

## Contributing

For detailed information on library development, building, testing, and contributing guidelines, please see [CONTRIBUTING.md](packages/skia/CONTRIBUTING.md).

## PDF fork (3.13.1 / Skia m158a)

This fork adds `Skia.PDF` and `renderAsPDF` to React Native Skia 3.13.1 on
iOS, Android, macOS and Web. Install it under the canonical dependency name so
that libraries importing `react-native-skia` share one runtime:

```sh
npm install react-native-skia@npm:react-native-skia-pdf@3.13.1
```

PDF pages use points (72 points per inch). Call `beginPage`, draw with its
canvas, then call `endPage`; after all pages call `close()` for a `Uint8Array`
(`makeData()` and `getBase64()` read the same bytes). A page canvas must not be
used after its page ends. `abort()` discards an unfinished document.
`renderAsPDF([{ width, height, element }], metadata)` renders Skia React
elements; resolve asynchronous images and fonts before invoking it. Check
`Skia.PDF.isAvailable()` before creating a document.

```ts
import { Skia, renderAsPDF } from "react-native-skia";

const doc = Skia.PDF.MakeDocument({ title: "Report" });
const canvas = doc.beginPage(612, 792);
canvas.drawCircle(306, 396, 100, Skia.Paint());
doc.endPage();
const bytes = doc.close();
```

### Native binaries

The native Skia binaries are built with `skia_enable_pdf` and published as the
GitHub release `binaries-<version>` of this fork
(`https://github.com/marqroldan/react-native-skia/releases`), which
`binaries.json` pins; its `capabilities.pdf` records that every `libskia.a`
links the PDF backend. Gradle, CocoaPods and SwiftPM download them from there;
`REACT_NATIVE_SKIA_BINARIES_URL` still selects a mirror. Dawn is the upstream
release's, so it pairs with the `react-native-webgpu` of the same release (same
version and Dawn commit).

### Web

The web loader bundles CanvasKit with PDF, WebGL, and software rendering.
Serve the matching `src/web/canvaskit.wasm` from your app. The
`setup-skia-web` command copies it to `public/` for Expo with Metro or to
the folder you pass for other setups.

```sh
npx setup-skia-web          # Expo: public/canvaskit.wasm
npx setup-skia-web static   # any folder your web server serves
```

```ts
import { LoadSkiaWeb } from "react-native-skia/lib/module/web";
await LoadSkiaWeb({ locateFile: (file) => `/${file}` });
```

Pass the stock initializer explicitly when using its CDN binary. Stock
CanvasKit reports `Skia.PDF.isAvailable()` as `false`.

```ts
import CanvasKitInit from "canvaskit-wasm/bin/full/canvaskit";
import { version } from "canvaskit-wasm/package.json";

await LoadSkiaWeb({
  CanvasKitInit,
  locateFile: (file) =>
    `https://cdn.jsdelivr.net/npm/canvaskit-wasm@${version}/bin/full/${file}`,
});
```

### Building a release

From `packages/skia`, with the submodules checked out:

```sh
yarn build-skia                      # every Android ABI and Apple SDK, with SkPDF
yarn build-dawn
yarn package-binaries --skia-version=m158a --update-binaries-json
# upload build/release/* as the fork's GitHub release binaries-158.1.0
yarn build-canvaskit-web-pdf         # dist/canvaskit-web-pdf, restages src/web
# commit src/web/{CanvasKitInitWithPDF.js,CanvasKitPDFWasmFingerprint.js,canvaskit.wasm}
yarn build
node scripts/pack-pdf-package.js --version=3.13.1 --release-dir=build/release
```

`yarn build-skia` and `yarn copy-skia-headers` fetch `dawn-headers.zip` from
upstream's `binaries-<version>` release (the asset is upstream's, byte for byte),
so they work before the fork's release exists. `package-binaries` checks the PDF
symbols of every `libskia.a` with `llvm-nm` (`LLVM_NM`, else the NDK's from
`ANDROID_NDK`, else the one on `PATH`), slice by slice for the Apple libraries.

Until `build/release` is uploaded, Gradle, CocoaPods and SwiftPM can't download
the fork's native assets. Build the example against them from a local mirror,
laid out as `<dir>/binaries-158.1.0/<asset>`:

```sh
mkdir -p build/mirror
ln -s "$PWD/build/release" build/mirror/binaries-158.1.0
export REACT_NATIVE_SKIA_BINARIES_URL="file://$PWD/build/mirror"
```

The mirror then also serves `dawn-headers.zip`, which `build/release` holds.

To reuse upstream Dawn, stage its unpacked archives in `libs/dawn` and pass
`--dawn-release-dir=/path/to/upstream-assets` to `package-binaries`. Put the
upstream release manifest in that directory as `checksums.json`. The packer
verifies the original Dawn files and copies them byte for byte so they match
the checksums pinned by `react-native-webgpu`.
