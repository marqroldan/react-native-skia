import type { CanvasKit, CanvasKitInitOptions } from "canvaskit-wasm";

/**
 * The PDF-enabled CanvasKit initializer (canvaskit.js of the build in
 * dist/canvaskit-web-pdf), staged next to this declaration by
 * scripts/stage-canvaskit-web-pdf-loader.js.
 */
declare const CanvasKitInitWithPDF: (
  options?: CanvasKitInitOptions
) => Promise<CanvasKit>;

// canvaskit.js is CommonJS: its initializer is the module's default export.
// eslint-disable-next-line import/no-default-export
export default CanvasKitInitWithPDF;
