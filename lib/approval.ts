import { db } from "./db";
import { Problem } from "./http";
import { remote, sendText } from "./evolution";
import type { Grant } from "@prisma/client";
import { allowedPeer } from "./policy";
type Intent = {
  lineId: string;
  actor: string;
  key: string;
  jid: string;
  body: string;
  kind: "text" | "read";
  chatApproval?: boolean;
  directSend?: boolean;
};
export const expiry = () => new Date(Date.now() - 30 * 60_000);
type Decision = "approve" | "reject";
export type AskUser = (question: string) => Promise<Decision | null>;
function question(jid: string, body: string) {
  return `Destinatário: ${jid}\nMensagem: ${JSON.stringify(body)}\nVocê aprova ou reprova o envio deste rascunho?`;
}

export async function reviewDraft(grant: Grant, id: string, decision?: Decision, askUser?: AskUser) {
  const where = { id, actor: grant.id, lineId: grant.lineId, kind: "text" };
  const row = await db.approval.findFirst({ where });
  if (!row) throw new Problem(404, "Rascunho não encontrado nesta integração.");
  const scope = row.jid.endsWith("@g.us") ? "responder_grupo" : "responder_conversa";
  allowedPeer(grant, scope, row.jid);
  const result = (status: string) => ({ approval_id: id, chat_id: row.jid, status });
  if (!grant.chatApproval)
    throw new Problem(403, "A aprovação pelo assistente está desativada. O administrador pode habilitar ‘Aprovar pelo assistente’ uma vez nesta integração.");
  if (row.state !== "pending") {
    if (decision && (decision === "reject") !== (row.state === "denied"))
      throw new Problem(409, "O rascunho já recebeu outra decisão.");
    return result(row.state);
  }
  if (row.createdAt < expiry()) throw new Problem(409, "Rascunho expirado. Prepare outro para revisão.");
  let answer: Decision | null | undefined = decision;
  if (!answer) {
    if (!askUser) throw new Problem(409, "Mostre o destinatário e o texto. Aguarde uma resposta explícita do usuário e repita review_draft com decision.");
    answer = await askUser(question(row.jid, row.body));
  }
  if (!answer) return result("pending");
  const state = answer === "approve" ? "approved" : "denied";
  const updated = await db.approval.updateMany({
    where: {
      ...where, state: "pending", createdAt: { gte: expiry() },
      line: { grants: { some: { id: grant.id, scopes: { has: scope }, chatApproval: true } } },
    },
    data: { state },
  });
  if (!updated.count) {
    const current = await db.approval.findFirst({ where });
    if (current?.state !== state) throw new Problem(409, "Rascunho expirado, acesso alterado ou decisão já registrada.");
  }
  return result(state);
}
export async function requestAction(
  intent: Intent,
  dispatch = false,
  manual = false,
) {
  const { lineId, actor, key, jid, body, kind } = intent;
  const direct = intent.directSend === true && kind === "text";
  await db.approval.createMany({
    data: [{ lineId, actor, key, jid, body, kind, state: manual ? "approved" : "pending" }],
    skipDuplicates: true,
  });
  const request = await db.approval.findUniqueOrThrow({
    where: { lineId_actor_key: { lineId, actor, key } },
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
    status: row.state === "pending" && row.createdAt < expiry() ? "expired" : row.state,
    ...(row.kind === "text" && row.state === "pending" && row.createdAt >= expiry() ? {
      review: {
        question: question(row.jid, row.body),
        instruction: direct
          ? "Rascunho salvo. Quando o usuário pedir envio, chame send_text_message com o mesmo chat_id, texto e chave. O envio direto está habilitado."
          : intent.chatApproval
          ? "Mostre a pergunta ao usuário. Abra a confirmação com review_draft ou aguarde a próxima resposta explícita neste chat e registre approve ou reject com review_draft. Envie apenas após approved usando os mesmos argumentos. Em caso de recusa, encerre."
          : "Para decidir aqui, habilite Aprovar pelo assistente uma vez em Integrações. A decisão deste rascunho também está disponível no painel.",
      },
    } : {}),
  });
  if (!dispatch || (request.state !== "approved" && !(direct && request.state === "pending"))) return result(request);
  const claimed = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Line" WHERE "id"=${lineId} FOR UPDATE`;
    const current = await tx.approval.findUniqueOrThrow({
      where: { id: request.id },
    });
    if (current.state !== "approved") {
      if (!direct || current.state !== "pending") return false;
      const [grant] = await tx.$queryRaw<Pick<Grant, "directSend" | "scopes" | "peers" | "invites">[]>`SELECT "directSend", "scopes", "peers", "invites" FROM "Grant" WHERE "id"=${actor} AND "lineId"=${lineId} FOR SHARE`;
      if (!grant?.directSend) throw new Problem(403, "Envio direto desabilitado para esta credencial.");
      allowedPeer(grant, jid.endsWith("@g.us") ? "responder_grupo" : "responder_conversa", jid);
    }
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
    const claim = await tx.approval.updateMany({
      where: { id: current.id, state: current.state },
      data: { state: "processing", dispatchedAt: new Date() },
    });
    return claim.count === 1;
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
