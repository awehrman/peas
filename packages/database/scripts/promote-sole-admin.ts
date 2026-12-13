#!/usr/bin/env tsx
/**
 * Promotes the only User row to ADMIN (no-op if already ADMIN).
 *
 * Usage:
 *   yarn workspace @peas/database exec dotenv -e ../../.env.local -- tsx scripts/promote-sole-admin.ts
 */
import { prisma } from "../src/client.js";

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, username: true, userType: true },
    orderBy: { createdAt: "asc" },
  });
  console.log("users:", JSON.stringify(users, null, 2));
  if (users.length === 0) {
    console.error("No users found");
    process.exitCode = 1;
    return;
  }
  if (users.length > 1) {
    console.error(
      "Multiple users found — not auto-updating. Update the row you want with userType = ADMIN."
    );
    process.exitCode = 1;
    return;
  }
  const user = users[0]!;
  if (user.userType === "ADMIN") {
    console.log(`Already ADMIN: ${user.email} (${user.username})`);
    return;
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { userType: "ADMIN" },
    select: { id: true, email: true, username: true, userType: true },
  });
  console.log("promoted:", JSON.stringify(updated, null, 2));
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
