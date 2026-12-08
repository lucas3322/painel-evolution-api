import { authorize } from "@/lib/auth";
import { runTool } from "@/lib/registry";
import { failure, jsonBody, reply } from "@/lib/http";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ tool: string }> },
) {
  try {
    return reply(
      await runTool(
        await authorize(req),
        (await ctx.params).tool,
        await jsonBody(req),
      ),
    );
  } catch (err) {
    return failure(err);
  }
}
