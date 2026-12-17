import { seedDefaultUsers } from "../src/lib/auth/defaultUsers";
import { prisma } from "../src/lib/prisma";

async function main() {
  const count = await seedDefaultUsers();
  console.log(`Seeded ${count} default RBAC user accounts (owner, kasir, developer).`);
}

main()
  .catch((err) => {
    console.error("Failed to seed users:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
