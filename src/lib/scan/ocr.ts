/** What the reader can look for. English is always included, because numbers, links and bank names are written in it. */
export const IMAGE_LANGUAGES = [
  ["eng+hin", "English or Hindi"],
  ["eng+ben", "Bengali"],
  ["eng+guj", "Gujarati"],
  ["eng+mar", "Marathi"],
  ["eng+tam", "Tamil"],
  ["eng+tel", "Telugu"],
] as const;
export type ImageLanguage = (typeof IMAGE_LANGUAGES)[number][0];

/**
 * Read the text in an image in the browser. Nothing is uploaded for this step.
 * English and Hindi by default, since many scam SMS and forwards in India mix both.
 */
export async function readImageText(file: Blob, onProgress: (p: number) => void, languages: ImageLanguage = "eng+hin"): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(languages.split("+"), 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

