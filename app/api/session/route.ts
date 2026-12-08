import { cookies } from "next/headers";
import { z } from "zod";
import { login } from "@/lib/auth";
import { failure, jsonBody, originCheck, reply } from "@/lib/http";
export async function POST(req: Request) {
  try {
    originCheck(req);
    const { email, password } = z
      .object({ email: z.string().email(), password: z.string().max(1024) })
      .parse(await jsonBody(req));
    await login(email, password);
    return reply({ ok: true });
  } catch (err) {
    return failure(err);
  }
}
export async function DELETE(req: Request) {
  try {
    originCheck(req);
    (await cookies()).delete("ev_session");
    return reply({ ok: true });
  } catch (err) {
    return failure(err);
  }
}
