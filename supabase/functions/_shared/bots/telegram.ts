// The parts of a Telegram message that Trustek reads.

interface Entity {
  type: string;
  url?: string;
}

export interface TelegramMessage {
  chat: { id: number; type?: string };
  from?: { id: number };
  text?: string;
  caption?: string;
  entities?: Entity[];
  caption_entities?: Entity[];
  photo?: Array<{ file_id: string; file_size?: number }>;
  document?: { file_id: string; file_size?: number; mime_type?: string };
}

/** The message's text plus any address hidden behind linked words, which is where scam links often sit. */
export function telegramText(message: TelegramMessage): string {
  const text = message.text ?? message.caption ?? "";
  const hidden = (message.entities ?? message.caption_entities ?? []).flatMap((e) => (e.type === "text_link" && e.url && !text.includes(e.url) ? [e.url] : []));
  return [text, ...new Set(hidden)].filter(Boolean).join("\n");
}

/** The picture to read: the largest size of a photo, or an image sent as a file. */
export function telegramImage(message: TelegramMessage): { fileId: string; size: number; mime: string } | null {
  const photo = message.photo?.at(-1);
  if (photo) return { fileId: photo.file_id, size: photo.file_size ?? 0, mime: "image/jpeg" };
  const file = message.document;
  if (file?.mime_type?.startsWith("image/")) return { fileId: file.file_id, size: file.file_size ?? 0, mime: file.mime_type };
  return null;
}

/** "/start", "/help@TrustekBot", "/start from-site", or a plain greeting. */
export const isGreeting = (text: string) => /^(\/(start|help)(@\w+)?(\s+\S*)?|start|help|hi|hello|namaste)$/i.test(text.trim());
