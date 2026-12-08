import { Prisma } from "@prisma/client";
import { z, ZodError } from "zod";

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function setting(name: string, min = 1) {
  const value = process.env[name];
  if (!value || value.length < min)
    throw new Problem(503, "Configuração pendente no servidor.");
  return value;
}
export function originCheck(req: Request, required = true) {
  const origin = req.headers.get("origin");
  if (
    (!origin && required) ||
    (origin && origin !== new URL(setting("APP_URL")).origin)
  )
    throw new Problem(403, "Origem não autorizada.");
}
export async function jsonBody(req: Request, limit = 65536) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem(400, "Envie um corpo JSON.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new Problem(413, "Corpo muito grande.");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Problem(400, "JSON inválido.");
  }
}
export function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export function failure(error: unknown) {
  if (error instanceof Problem)
    return reply({ error: error.message }, error.status);
  if (error instanceof ZodError)
    return reply({ error: "Confira os campos informados." }, 400);
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002")
      return reply({ error: "Este cadastro já existe." }, 409);
    if (["P2025", "P2003"].includes(error.code))
      return reply({ error: "Cadastro não encontrado." }, 404);
  }
  console.error(
    "Erro na operação",
    error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error instanceof Error ? error.name : "desconhecido",
  );
  return reply(
    { error: "Falha no servidor. Confira a conexão com o banco." },
    500,
  );
}
export const label = z.string().trim().min(1).max(100);
