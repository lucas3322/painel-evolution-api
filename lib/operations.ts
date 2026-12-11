import type { Grant, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { joinGroup } from "./evolution";
import { requestAction } from "./approval";
import {
  allowedPeer,
  checkScope,
  invite,
  textBody,
  type Scope,
} from "./policy";
import { Problem } from "./http";
import { messageSlice, privateChatByName } from "./history";

export const readArgs = {
  destino: z.string().trim().min(1).max(160).optional(),
  limite: z.number().int().min(1).max(100).default(40),
  cursor: z.string().max(300).optional(),
};
export const sendArgs = {
  destino: z.string(),
  texto: textBody,
  idempotency_key: z.string().regex(/^[\w.-]{8,128}$/),
};
export const joinArgs = { convite: invite };

export async function execute(grant: Grant, tool: Scope, raw: unknown) {
  checkScope(grant, tool);
  if (tool === "entrar_grupo") {
    const { convite } = z.object(joinArgs).strict().parse(raw);
    if (!grant.invites.includes(convite))
      throw new Problem(403, "Convite sem autorização.");
    await joinGroup(grant.lineId, convite);
    return { aceito: true };
  }
  if (tool.startsWith("responder")) {
    const { destino, texto, idempotency_key } = z
      .object(sendArgs)
      .strict()
      .parse(raw);
    return requestAction({
      lineId: grant.lineId,
      actor: grant.id,
      chatApproval: grant.chatApproval,
      directSend: grant.directSend,
      key: idempotency_key,
      jid: allowedPeer(grant, tool, destino),
      kind: "text",
      body: texto,
    }, grant.directSend);
  }
  const { destino, limite, cursor } = z.object(readArgs).strict().parse(raw);
  const byName = tool === "ler_conversa" && destino && !destino.includes("@") && /\p{L}/u.test(destino);
  if (destino && (byName || cursor?.startsWith("wa:"))) {
    const peer = byName ? await privateChatByName(grant, destino) : allowedPeer(grant, tool, destino);
    if (cursor && !cursor.startsWith("wa:")) throw new Problem(400, "Cursor inválido para esta consulta.");
    const page = await messageSlice(grant, peer, limite + 1, cursor?.slice(3));
    const more = page.length > limite;
    if (more) page.pop();
    return {
      chat_id: peer,
      mensagens: page.map(m => ({
        id: m.message_id, remoteId: m.message_id, jid: m.chat_id, sender: m.sender,
        outgoing: m.direction === "sent", body: m.text, sentAt: m.timestamp,
      })),
      proximoCursor: more ? "wa:" + page[page.length - 1].message_id : null,
    };
  }
  const where: Prisma.MessageWhereInput = {
    lineId: grant.lineId,
    jid: destino
      ? allowedPeer(grant, tool, destino)
      : {
          endsWith: tool === "ler_grupo" ? "@g.us" : undefined,
          not: tool === "ler_conversa" ? { endsWith: "@g.us" } : undefined,
          in: grant.peers.length ? grant.peers : undefined,
        },
  };
  if (cursor) {
    const boundary = await db.message.findFirst({
      where: { ...where, id: cursor },
      select: { id: true, sentAt: true },
    });
    if (!boundary)
      throw new Problem(400, "Cursor inválido para esta consulta.");
    where.OR = [
      { sentAt: { lt: boundary.sentAt } },
      { sentAt: boundary.sentAt, id: { lt: boundary.id } },
    ];
  }
  const rows = await db.message.findMany({
    where,
    orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    take: limite + 1,
    select: {
      id: true,
      remoteId: true,
      jid: true,
      sender: true,
      outgoing: true,
      body: true,
      sentAt: true,
    },
  });
  const more = rows.length > limite;
  if (more) rows.pop();
  return {
    mensagens: rows,
    proximoCursor: more ? rows[rows.length - 1].id : null,
  };
}
