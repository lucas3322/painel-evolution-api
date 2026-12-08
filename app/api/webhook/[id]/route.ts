import { equal, hookKey } from "@/lib/auth";
import { db } from "@/lib/db";
import { stateOf } from "@/lib/evolution";
import { incoming } from "@/lib/incoming";
import { failure, jsonBody, Problem, reply } from "@/lib/http";
import { z } from "zod";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    if (!equal(req.headers.get("x-webhook-token") ?? "", hookKey(id)))
      throw new Problem(401, "Webhook não autorizado.");
    const payload = z
      .object({ instance: z.string(), event: z.string(), data: z.unknown() })
      .parse(await jsonBody(req, 4 * 1024 * 1024));
    if (payload.instance !== id)
      throw new Problem(403, "Instância incompatível.");
    const event = payload.event.toUpperCase().replaceAll(".", "_");
    if (event === "CONNECTION_UPDATE") {
      const { state } = z
        .object({ state: z.enum(["open", "connecting", "close"]) })
        .parse(payload.data);
      await db.line.update({ where: { id }, data: { state: stateOf(state) } });
    }
    if (["MESSAGES_UPSERT", "SEND_MESSAGE"].includes(event)) {
      const list = Array.isArray(payload.data) ? payload.data : [payload.data];
      const data = list
        .map((raw) => incoming(id, raw))
        .filter((m) => m !== null);
      if (data.length)
        await db.message.createMany({ data, skipDuplicates: true });
    }
    return reply({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
