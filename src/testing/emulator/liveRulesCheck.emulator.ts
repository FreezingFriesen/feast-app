/// <reference types="node" />
// Proves the A3 live Security Rules check (src/testing/live/liveRulesCheck.ts) on the
// emulators, against the real firestore.rules, before a person runs it on the real
// project: two accounts with usernames, every check passes, nothing personal is printed,
// and it cleans up after itself.
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, getDocsFromServer } from "firebase/firestore";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFirebaseHarness, EMULATOR_PROJECT_ID } from "../contracts/firebaseHarness";
import { REPO_ROOT } from "./runIngredientImport";

const PASSWORD = "correct horse battery";
const harness = createFirebaseHarness();
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

afterAll(async () => {
  await harness.dispose();
  await env.cleanup();
});

// A test account with a username and profile, made the way the app makes them.
async function account() {
  const backend = harness.createBackend();
  const email = harness.uniqueEmail();
  const signedUp = await backend.auth.signUp({ email, password: PASSWORD });
  if (!signedUp.ok) throw new Error(`Couldn't sign up: ${signedUp.error}`);
  const claim = await backend.usernames.claim(signedUp.user.uid, harness.uniqueUsername());
  if (!claim.ok) throw new Error(`Couldn't claim a username: ${claim.reason}`);
  return { email, uid: signedUp.user.uid };
}

function runCheck(extraEnv: Record<string, string>): Promise<{ status: number; stdout: string; stderr: string }> {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...extraEnv };
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs"), "src/testing/live/liveRulesCheck.ts"],
      { cwd: REPO_ROOT, env: childEnv, encoding: "utf8" },
      (error, stdout, stderr) => resolve({ status: error ? Number(error.code ?? 1) : 0, stdout, stderr }),
    );
  });
}

async function a3RulesDocuments(uid: string): Promise<string[]> {
  const ids: string[] = [];
  await env.withSecurityRulesDisabled(async (context) => {
    for (const name of ["recipes", "mealPlanEntries"]) {
      const snapshot = await getDocsFromServer(collection(context.firestore(), `users/${uid}/${name}`));
      ids.push(...snapshot.docs.map((document) => document.id).filter((id) => id.startsWith("a3_rules_")));
    }
  });
  return ids;
}

describe("A3 live Rules check, proven on the emulators", () => {
  it("passes every check against firestore.rules, prints nothing personal and cleans up", async () => {
    const a = await account();
    const b = await account();
    const result = await runCheck({
      A3_USER_A_EMAIL: a.email,
      A3_USER_A_PASSWORD: PASSWORD,
      A3_USER_B_EMAIL: b.email,
      A3_USER_B_PASSWORD: PASSWORD,
    });

    const lines = result.stdout.trim().split(/\r?\n/);
    const checks = lines.filter((line) => /^(PASS|FAIL)/.test(line));
    expect(lines.filter((line) => line.startsWith("FAIL"))).toEqual([]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(checks.length).toBeGreaterThanOrEqual(40);
    expect(checks.filter((line) => line.startsWith("PASS denied"))).toHaveLength(21);
    expect(lines[lines.length - 1]).toBe(`Summary: ${checks.length} passed, 0 failed, ${checks.length} checks.`);
    for (const secret of [a.email, b.email, a.uid, b.uid, PASSWORD]) expect(result.stdout).not.toContain(secret);

    expect(await a3RulesDocuments(a.uid)).toEqual([]);
    expect(await a3RulesDocuments(b.uid)).toEqual([]);
  });

  it("refuses to start without both accounts' details", async () => {
    const result = await runCheck({ A3_USER_A_EMAIL: "", A3_USER_A_PASSWORD: "", A3_USER_B_EMAIL: "", A3_USER_B_PASSWORD: "" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Set A3_USER_A_EMAIL and A3_USER_A_PASSWORD");
  });
});
