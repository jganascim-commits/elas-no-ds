import { execSync } from "node:child_process";

const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL || "file:./dev.db",
};

function run(cmd) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}

run("npx prisma generate");

// Em ambiente Vercel ou sem banco local ainda, garante o schema e carga inicial do 1º TDS
if (process.env.VERCEL === "1" || process.env.SEED_ON_BUILD === "1") {
  run("npx prisma db push --skip-generate");
  run("npx tsx prisma/seed.ts");
}

run("npx next build");
