// Runs on every build: seeds Maracas Bay demo data ONLY when the database has no beaches.
// Never touches a database that already has data.
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { execSync } from "node:child_process";

const schema = new URL(process.env.DATABASE_URL!).searchParams.get("schema") || undefined;
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }, schema ? { schema } : undefined) });

async function main() {
  const n = await prisma.beach.count();
  await prisma.$disconnect();
  if (n === 0) {
    console.log("Empty database: seeding demo data");
    execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
  } else {
    console.log(`Database has ${n} beach(es): skipping seed`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
