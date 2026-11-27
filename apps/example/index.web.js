import { AppRegistry } from "react-native";
import { LoadSkiaWeb } from "react-native-skia/src/web";

import App from "./src/App";
import { name as appName } from "./app.json";

AppRegistry.registerComponent(appName, () => App);

const rootTag = document.getElementById("root");

if (process.env.NODE_ENV !== "production") {
  if (!rootTag) {
    throw new Error(
      'Required HTML element with id "root" was not found in the document HTML.'
    );
  }
}

// The PDF-enabled CanvasKit bundled with react-native-skia. Its matching
// canvaskit.wasm is served by metro.config.js (it isn't the stock
// canvaskit-wasm binary, so a CDN copy doesn't fit).
LoadSkiaWeb({ locateFile: (file) => `/${file}` }).then(() => {
  window.CanvasKit = global.CanvasKit;
  AppRegistry.runApplication(appName, { rootTag });
});
