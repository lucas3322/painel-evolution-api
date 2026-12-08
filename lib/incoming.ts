import { z } from "zod";
import { jid } from "./policy";
const item = z.object({
  key: z.object({
    id: z.string().min(1),
    remoteJid: z.string(),
    fromMe: z.boolean().default(false),
    participant: z.string().nullish(),
  }),
  messageTimestamp: z.union([z.number(), z.string()]).nullish(),
  message: z.unknown(),
  messageType: z.string().nullish(),
});
const content = z
  .object({
    conversation: z.string().optional(),
    extendedTextMessage: z.object({ text: z.string().optional() }).optional(),
    imageMessage: z.object({ caption: z.string().optional() }).optional(),
    videoMessage: z.object({ caption: z.string().optional() }).optional(),
    documentMessage: z.object({ fileName: z.string().optional() }).optional(),
  })
  .passthrough();

export function incoming(lineId: string, raw: unknown) {
  const parsed = item.safeParse(raw);
  if (!parsed.success) return null;
  const { key, message, messageTimestamp, messageType } = parsed.data;
  let peer;
  try {
    peer = jid(key.remoteJid);
  } catch {
    return null;
  }
  const node = content.safeParse(message);
  const m = node.success ? node.data : {};
  const body =
    m.conversation ??
    m.extendedTextMessage?.text ??
    m.imageMessage?.caption ??
    m.videoMessage?.caption ??
    m.documentMessage?.fileName ??
    "[" + (messageType || "Mensagem sem texto") + "]";
  const millis = Number(messageTimestamp) * 1000;
  return {
    lineId,
    jid: peer,
    remoteId: key.id,
    sender: key.participant ?? null,
    outgoing: key.fromMe,
    body: body.slice(0, 65536),
    sentAt:
      millis > 0 && millis < 253402300799000 ? new Date(millis) : new Date(),
  };
}
