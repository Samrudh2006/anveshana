/* The gate in front of any active scan.
 *
 * Scanning a host you do not own or have written permission to test is an
 * offence under India's IT Act, so this is not a warning label: a scan function
 * calls authorize() and refuses to run without an allowed decision. The
 * declaration is recorded with the target it covers and the time it was made,
 * so a case can show what was authorised and when.
 */
export const KINDS = ["owner", "written-permission"];

export function authorize(request, declaration) {
  const target = String((request && request.target) || "").trim().toLowerCase();
  if (!target) {
    return { allowed: false, reason: "no target: a scan needs a host or address to scan" };
  }
  if (!declaration) {
    return { allowed: false, reason: "no declaration: the operator must state that they own the target or hold written permission to test it" };
  }
  if (!KINDS.includes(declaration.kind)) {
    return { allowed: false, reason: "the declaration must be one of " + KINDS.join(", ") + ", not " + JSON.stringify(declaration.kind) };
  }
  const declaredTarget = String(declaration.target || "").trim().toLowerCase();
  if (!declaredTarget) {
    return { allowed: false, reason: "the declaration names no target, so it authorises nothing" };
  }
  if (declaredTarget !== target) {
    return { allowed: false, reason: "the declaration covers " + declaredTarget + ", not " + target + ": a declaration is bound to one target" };
  }
  if (declaration.kind === "written-permission") {
    const evidence = String(declaration.evidence || "").trim();
    if (evidence.length < 8) {
      return { allowed: false, reason: "written permission needs evidence recorded with it (who gave it, and where it is held); an assertion alone is not permission" };
    }
  }
  const at = String(declaration.at || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) {
    return { allowed: false, reason: "the declaration carries no timestamp, and an undated declaration cannot be shown to have been made before the scan" };
  }
  return {
    allowed: true,
    target,
    kind: declaration.kind,
    at,
    evidence: declaration.evidence || null,
    statement: "This scan is limited to " + target + ", declared " + declaration.kind + " at " + at +
      ". Scanning any other host needs its own declaration."
  };
}

export function refuseIfNotAuthorized(request, declaration) {
  const decision = authorize(request, declaration);
  if (!decision.allowed) {
    const err = new Error("scan refused: " + decision.reason);
    err.code = "NOT_AUTHORIZED";
    throw err;
  }
  return decision;
}
