import { db } from "./db";
import { Problem } from "./http";
import { remote, sendText } from "./evolution";
type Intent = {
  lineId: string;
  actor: string;
  key: string;
  jid: string;
  body: string;
  kind: "text" | "read";
};
export const expiry = () => new Date(Date.now() - 30 * 60_000);
export async function requestAction(
  intent: Intent,
  dispatch = false,
  manual = false,
) {
  const { lineId, actor, key, jid, body, kind } = intent;
  const request = await db.approval.upsert({
    where: { lineId_actor_key: { lineId, actor, key } },
    update: {},
    create: { ...intent, state: manual ? "approved" : "pending" },
  });
  if (request.jid !== jid || request.body !== body || request.kind !== kind)
    throw new Problem(
      409,
      "Chave de idempotência já usada para outra operação.",
    );
  const result = (row: typeof request) => ({
    approval_id: row.id,
    chat_id: row.jid,
    message_id: row.remoteId,
    timestamp: (row.dispatchedAt ?? row.createdAt).toISOString(),
    status: row.state,
  });
  if (!dispatch || request.state !== "approved") return result(request);
  const claimed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Line" WHERE "id"=${lineId} FOR UPDATE`;
    const current = await tx.approval.findUniqueOrThrow({
      where: { id: request.id },
    });
    if (current.state !== "approved") return false;
    if (current.createdAt < expiry())
      throw new Problem(409, "Aprovação expirada. Crie outro rascunho.");
    if (
      kind === "text" &&
      (await tx.approval.count({
        where: {
          lineId,
          kind,
          dispatchedAt: { gt: new Date(Date.now() - 60000) },
        },
      })) >= 5
    )
      throw new Problem(429, "Limite de cinco envios por minuto atingido.");
    await tx.approval.update({
      where: { id: current.id },
      data: { state: "processing", dispatchedAt: new Date() },
    });
    return true;
  });
  if (!claimed)
    return result(
      await db.approval.findUniqueOrThrow({ where: { id: request.id } }),
    );
  // Persist the claim before making the external call. A timeout must never trigger an automatic resend.
  try {
    let remoteId: string | null = null;
    if (kind === "text") remoteId = (await sendText(lineId, jid, body)).id;
    else {
      const ids: string[] = JSON.parse(body);
      if (ids.length)
        await remote("/chat/markMessageAsRead/" + lineId, {
          readMessages: ids.map((id) => ({
            id,
            remoteJid: jid,
            fromMe: false,
          })),
        });
    }
    return result(
      await db.approval.update({
        where: { id: request.id },
        data: { state: kind === "text" ? "sent" : "read", remoteId },
      }),
    );
  } catch {
    await db.approval.update({
      where: { id: request.id },
      data: { state: "unknown" },
    });
    throw new Problem(
      502,
      "Resultado não confirmado pela Evolution. Confira o histórico antes de criar outra solicitação.",
    );
  }
}
