import { PrismaClient } from "@prisma/client";

const cache = globalThis as unknown as { prisma?: PrismaClient };
export const db = cache.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") cache.prisma = db;
