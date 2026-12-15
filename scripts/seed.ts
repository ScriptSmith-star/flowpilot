import "dotenv/config";

async function main() {
  const { seedDatabase } = await import("../src/lib/seed");
  const res = await seedDatabase();
  console.log(`Seeded ${res.workflows} workflows and ${res.runs} historical runs.`);
  process.exit(0);
}

main().catch((e) => {
  console.error("Seed failed:", e);
  process.exit(1);
});
