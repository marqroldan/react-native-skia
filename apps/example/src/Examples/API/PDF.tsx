import React, { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  Canvas,
  Circle,
  Fill,
  Group,
  Rect,
  Skia,
  renderAsPDF,
} from "react-native-skia";

import { styles } from "./PDF.styles";

// One page of US Letter, in PDF points (72 per inch).
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;

// The same scene on screen and in the PDF: shapes only, so there are no
// asynchronous assets to resolve before rendering.
const Scene = ({ size }: { size: number }) => (
  <Group>
    <Fill color="white" />
    <Rect
      x={size * 0.1}
      y={size * 0.1}
      width={size * 0.8}
      height={size * 0.8}
      color="#61dafb"
    />
    <Circle cx={size / 2} cy={size / 2} r={size * 0.3} color="#ff4081" />
  </Group>
);

const isPDF = (bytes: Uint8Array) =>
  String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";

// Draws a page with the imperative API: MakeDocument, beginPage, endPage,
// close.
const makeDocument = () => {
  const doc = Skia.PDF.MakeDocument({
    title: "React Native Skia PDF",
    creator: "example",
    creationDate: new Date(),
  });
  const canvas = doc.beginPage(PAGE_WIDTH, PAGE_HEIGHT);
  const paint = Skia.Paint();
  paint.setColor(Skia.Color("#ff4081"));
  canvas.drawCircle(PAGE_WIDTH / 2, PAGE_HEIGHT / 2, 200, paint);
  doc.endPage();
  const bytes = doc.close();
  const base64 = doc.getBase64();
  doc.dispose();
  return { bytes, base64 };
};

export const PDF = () => {
  const [status, setStatus] = useState("Press the button to generate PDFs.");

  const generate = useCallback(async () => {
    if (!Skia.PDF.isAvailable()) {
      setStatus("Skia.PDF is not available in this build.");
      return;
    }
    try {
      const imperative = makeDocument();
      const declarative = await renderAsPDF(
        [
          {
            width: PAGE_WIDTH,
            height: PAGE_HEIGHT,
            element: <Scene size={PAGE_WIDTH} />,
          },
        ],
        { title: "renderAsPDF" }
      );
      const ok = isPDF(imperative.bytes) && isPDF(declarative);
      setStatus(
        [
          ok ? "PDF OK" : "PDF INVALID",
          `MakeDocument: ${imperative.bytes.byteLength} bytes, base64 ${imperative.base64.length} chars`,
          `renderAsPDF: ${declarative.byteLength} bytes`,
        ].join("\n")
      );
    } catch (error) {
      setStatus(`PDF ERROR: ${(error as Error).message}`);
    }
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Canvas style={styles.preview}>
        <Scene size={200} />
      </Canvas>
      <Pressable style={styles.button} onPress={generate} testID="generate-pdf">
        <Text style={styles.buttonText}>Generate PDF</Text>
      </Pressable>
      <View>
        <Text style={styles.status} testID="pdf-status">
          {status}
        </Text>
      </View>
    </ScrollView>
  );
};
