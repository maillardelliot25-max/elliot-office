import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createClient() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  // Honour ?schema=<name> in DATABASE_URL (the app lives in its own schema on shared Postgres).
  const schema = new URL(process.env.DATABASE_URL).searchParams.get("schema") || undefined;
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL }, schema ? { schema } : undefined);
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
