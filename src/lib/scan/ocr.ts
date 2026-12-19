/**
 * Read the text in an image in the browser. Nothing is uploaded for this step.
 * English and Hindi by default, since many scam SMS and forwards in India mix both.
 */
export async function readImageText(file: Blob, onProgress: (p: number) => void, languages = "eng+hin"): Promise<string> {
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

