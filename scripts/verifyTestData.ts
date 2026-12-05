/// <reference types="node" />
// Read-only checks of one A3 test account in Firestore, the oracle for the Assignment 3
// cases that say "check in Firestore" (TC024, TC037, TC043, TC054, TC065, TC068 to TC072).
// Run by a person, never by the app. It never writes to Firestore.
//
//   GOOGLE_APPLICATION_CREDENTIALS=/path/outside/repo/key.json
//   npm run verify:test-data -- --email <account email> --expect-project <project ID> \
//     [--recipe-title <title>] [--title-prefix <text>] [--notes-prefix <text>] \
//     [--entry <YYYY-MM-DD:meal>] [--username <name>] [--uid-file <file.json>] [--ingredients-count]
//
// Prints one JSON summary. Per collection: total, live, soft deleted, invalid (what a phone
// would skip) and documents with keys the Rules don't allow, plus duplicate live titles and
// duplicate live meal slots. --uid-file remembers the account's user ID in a file outside
// the repo, so a run after the account is deleted can still check its documents (TC065).
// Never prints the email, the user ID or the project ID. The key is never opened here: the
// Firebase admin library reads the variable. With FIRESTORE_EMULATOR_HOST set, the same
// code reads the emulator instead.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { UID_PATTERN } from "../src/validation/patterns";
import { REMOTE_COLLECTIONS } from "../src/validation/syncSchema";
import { MAX_UID_FILE_BYTES } from "../src/validation/verifyArgsSchema";
import {
  parseVerifyArgs,
  readUidFile,
  recallUid,
  rememberUid,
  setupProblem,
  summariseAccount,
  summariseIngredients,
  summariseUsername,
  VERIFY_USAGE,
  type AccountDocuments,
  type RawDocument,
} from "./verifyTestDataCore";

const REPO_ROOT = resolve(__dirname, "..");

// A refusal is a plain Error tagged as one (no subclass), so its message is safe to print.
const refusal = (message: string) => Object.assign(new Error(message), { verifyRefusal: true as const });
const isRefusal = (error: unknown): error is Error => error instanceof Error && "verifyRefusal" in error;

// The admin app for the expected project. Refuses a credential for any other project.
async function openProject(expectProject: string) {
  const { applicationDefault, initializeApp } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  const { getAuth } = await import("firebase-admin/auth");

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    const emulatorProject = process.env.GCLOUD_PROJECT ?? "demo-feast";
    if (emulatorProject !== expectProject) {
      throw refusal("The emulator runs a different project than --expect-project. Nothing was read.");
    }
    const app = initializeApp({ projectId: emulatorProject });
    return { db: getFirestore(app), auth: getAuth(app), target: "the emulator" };
  }

  const credential = applicationDefault();
  // The library reads the key; this only asks it which project the key belongs to.
  const keyProject = await (credential as { getProjectId?: () => Promise<string> }).getProjectId?.().catch(() => undefined);
  if (!keyProject) throw refusal("Couldn't tell which project the credential belongs to. Nothing was read.");
  if (keyProject !== expectProject) {
    throw refusal("The credential is for a different project than --expect-project. Nothing was read.");
  }
  const app = initializeApp({ credential, projectId: expectProject });
  return { db: getFirestore(app), auth: getAuth(app), target: "Firestore" };
}

type Project = Awaited<ReturnType<typeof openProject>>;

// The account's user ID, or null if no account has the email (e.g. after TC065).
async function lookUpUid(auth: Project["auth"], email: string): Promise<string | null> {
  try {
    const user = await auth.getUserByEmail(email);
    if (!UID_PATTERN.test(user.uid)) throw refusal("The account's user ID has an unexpected format.");
    return user.uid;
  } catch (error) {
    if (isRefusal(error)) throw error;
    if ((error as { code?: string }).code === "auth/user-not-found") return null;
    throw refusal(`Couldn't look up the account (${(error as { code?: string }).code ?? "unknown error"}).`);
  }
}

// Every document in one of the account's synced collections. The path is built only from
// a checked user ID and the fixed collection list.
async function readCollection(db: Project["db"], uid: string, name: (typeof REMOTE_COLLECTIONS)[number]): Promise<RawDocument[]> {
  const snapshot = await db.collection(`users/${uid}/${name}`).get();
  return snapshot.docs.map((document) => ({ id: document.id, data: document.data() }));
}

// The uid file's text, or null if there is none. Size-capped before it is read.
function readUidFileText(path: string): string | null {
  if (!existsSync(path)) return null;
  if (statSync(path).size > MAX_UID_FILE_BYTES) throw refusal("--uid-file is too big to be a uid file. Nothing was changed.");
  return readFileSync(path, "utf8");
}

async function main() {
  const parsed = parseVerifyArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`${parsed.problem}\n${VERIFY_USAGE}`);
    process.exit(1);
  }
  const { args } = parsed;
  const problem = setupProblem(process.env, REPO_ROOT, args);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }

  const project = await openProject(args.expectProject);
  const uid = await lookUpUid(project.auth, args.email);
  const output: Record<string, unknown> = {
    target: project.target,
    readAt: new Date().toISOString(),
    account: uid === null ? "not found" : "found",
  };

  // The ID whose documents are checked: the account's, or the one remembered for it.
  let checkedUid = uid;
  if (args.uidFile) {
    const file = readUidFile(readUidFileText(args.uidFile));
    if (!file.ok) throw refusal("--uid-file isn't a valid uid file. Nothing was changed.");
    if (uid !== null) {
      const next = rememberUid(file.file, args.email, uid);
      if (next === null) throw refusal("Couldn't remember this account in --uid-file (it is full).");
      writeFileSync(args.uidFile, next, { encoding: "utf8", mode: 0o600 });
      output.uidFile = "remembered this account";
    } else {
      checkedUid = recallUid(file.file, args.email);
      output.uidFile = checkedUid === null ? "nothing remembered for this account" : "checked the remembered account";
    }
  }

  if (checkedUid !== null) {
    const profile = await project.db.doc(`users/${checkedUid}`).get();
    output.profile = profile.exists ? "present" : "absent";
    const docs: AccountDocuments = {
      recipes: await readCollection(project.db, checkedUid, "recipes"),
      mealPlanEntries: await readCollection(project.db, checkedUid, "mealPlanEntries"),
    };
    Object.assign(output, summariseAccount(docs, args));
  }

  if (args.username !== undefined) {
    // The name passed usernameSchema (^[a-z0-9_]{3,20}$), so it is safe as a document ID.
    const document = await project.db.doc(`usernames/${args.username}`).get();
    const holder = document.exists ? document.get("uid") : null;
    output.username = summariseUsername(args.username, holder === null ? null : typeof holder === "string" ? holder : "", checkedUid);
  }

  if (args.ingredientsCount) {
    const snapshot = await project.db.collection("ingredients").get();
    output.ingredients = summariseIngredients(snapshot.docs.map((document) => ({ id: document.id, data: document.data() })));
  }

  console.log(JSON.stringify(output, null, 2));
}

main().catch((error: unknown) => {
  const message = isRefusal(error) ? error.message : (error as { code?: string }).code ?? "unexpected error";
  console.error(`Verify failed: ${message}`);
  process.exit(1);
});
