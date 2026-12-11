import type { Grant } from "@prisma/client";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { catalog, visible } from "./tools";
import { execute, readArgs, sendArgs, joinArgs } from "./operations";
import { Problem } from "./http";
import type { AskUser } from "./approval";
const legacy = {
  ler_grupo: {
    description: "Lê o histórico local de grupos.",
    input: z.strictObject(readArgs),
    example: { limite: 5 },
  },
  ler_conversa: {
    description: "Lê conversas privadas. Informe em destino o nome completo e único para buscar o histórico da Evolution, ou use telefone com DDI ou JID para consultar o histórico local.",
    input: z.strictObject(readArgs),
    example: { limite: 5 },
  },
  responder_grupo: {
    description:
      "Responde ao grupo quando o envio direto estiver habilitado. Caso contrário, prepara o rascunho para aprovação.",
    input: z.strictObject(sendArgs),
    example: {
      destino: "120363123456@g.us",
      texto: "Obrigado!",
      idempotency_key: "grupo-0001",
    },
  },
  responder_conversa: {
    description:
      "Responde à conversa quando o envio direto estiver habilitado. Caso contrário, prepara o rascunho para aprovação.",
    input: z.strictObject(sendArgs),
    example: {
      destino: "5511999999999@s.whatsapp.net",
      texto: "Obrigado!",
      idempotency_key: "resposta-0001",
    },
  },
  entrar_grupo: {
    description: "Aceita um convite previamente autorizado.",
    input: z.strictObject(joinArgs),
    example: { convite: "ABCDEFGHIJKLMNOPQRSTUV" },
  },
};
type Name = keyof typeof catalog | keyof typeof legacy;
export function definitions(grant?: Grant) {
  return [...Object.entries(catalog), ...Object.entries(legacy)].flatMap(
    ([name, entry]) => {
      if (
        grant &&
        (Object.hasOwn(catalog, name)
          ? !visible(grant, name as keyof typeof catalog)
          : !grant.scopes.includes(name))
      )
        return [];
      const inputSchema = z.toJSONSchema(entry.input, {
        io: "input",
      }) as Tool["inputSchema"];
      const outputSchema =
        "output" in entry
          ? (z.toJSONSchema(entry.output) as Tool["outputSchema"])
          : name.startsWith("responder")
            ? (z.toJSONSchema(
                catalog.create_draft.output,
              ) as Tool["outputSchema"])
            : name === "entrar_grupo"
              ? {
                  type: "object" as const,
                  properties: { aceito: { type: "boolean" } },
                  required: ["aceito"],
                }
              : {
                  type: "object" as const,
                  properties: {
                    chat_id: { type: "string" },
                    mensagens: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "string" },
                          remoteId: { type: "string" },
                          jid: { type: "string" },
                          sender: { type: ["string", "null"] },
                          outgoing: { type: "boolean" },
                          body: { type: "string" },
                          sentAt: { type: "string" },
                        },
                      },
                    },
                    proximoCursor: { type: ["string", "null"] },
                  },
                  required: ["mensagens", "proximoCursor"],
                };
      return [
        {
          name: name as Name,
          description: name === "review_draft" && grant
            ? entry.description + (grant.chatApproval
              ? " Esta integração aceita a decisão por texto."
              : " Para esta credencial a aprovação pelo assistente está desativada. Para ativar, selecione Aprovar pelo assistente em Integrações.")
            : grant && (name === "send_text_message" || name.startsWith("responder_") || name === "create_draft")
              ? entry.description + (grant.directSend
                ? " Envio direto ativo nesta integração. Ao receber um pedido de envio, chame send_text_message diretamente."
                : " Esta integração exige aprovação por mensagem.")
              : entry.description,
          inputSchema,
          outputSchema,
          example: entry.example,
        },
      ];
    },
  );
}
export async function runTool(g: Grant, name: string, raw: unknown, askUser?: AskUser) {
  if (Object.hasOwn(catalog, name)) {
    const key = name as keyof typeof catalog;
    if (!visible(g, key)) throw new Problem(403, "Ferramenta sem permissão.");
    return catalog[key].run(g, raw, askUser);
  }
  if (Object.hasOwn(legacy, name))
    return execute(g, name as keyof typeof legacy, raw);
  throw new Problem(404, "Ferramenta desconhecida.");
}
