export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.DATABASE_URL) {
    console.info("[flowpilot] DATABASE_URL is unset; database workflows are disabled, but the portfolio demos remain available.");
    return;
  }
  try {
    const { ensureBootstrapAdmin } = await import("@/lib/auth");
    await ensureBootstrapAdmin();
    const { recoverStuckRuns } = await import("@/lib/db/queries");
    const n = await recoverStuckRuns();
    if (n > 0) console.log(`[flowpilot] marked ${n} interrupted run(s) as failed ("Server restarted during execution")`);
    if (process.env.AUTO_SEED !== "false") {
      const { seedIfEmpty } = await import("@/lib/seed");
      if (await seedIfEmpty()) console.log("[flowpilot] empty database detected — seeded demo workflows and history");
    }
  } catch (e) {
    console.error("[flowpilot] startup security/database initialization failed; refusing to start", e);
    throw e;
  }
}
