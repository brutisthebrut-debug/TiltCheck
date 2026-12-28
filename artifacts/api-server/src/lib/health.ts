/**
 * Liveness payload. `commit` names the deployed build so a live retest can
 * prove which merge is actually serving before judging a surface fixed or
 * broken (Dec 27, 2026: Richest tab seen minutes after PR #20 merged was
 * deploy lag, indistinguishable from a missed surface without this).
 * Render sets RENDER_GIT_COMMIT; unknown elsewhere. Commit SHAs of a public
 * repo are not secrets.
 */
export function healthPayload(env: NodeJS.ProcessEnv = process.env) {
  return {
    status: "ok",
    service: "tiltcheck-api",
    commit: env.RENDER_GIT_COMMIT?.trim() || "unknown",
  };
}
