// Pure helpers for the A3 live Security Rules check (liveRulesCheck.ts): reading the
// Firebase web config out of .env.local text, and turning one attempt's outcome into the
// single line the check prints. Nothing here touches the network or prints a value.
import { firebaseConfigSchema, type FirebaseConfig } from "@/validation/configSchema";

const CONFIG_NAMES: Record<keyof FirebaseConfig, string> = {
  apiKey: "EXPO_PUBLIC_FIREBASE_API_KEY",
  authDomain: "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "EXPO_PUBLIC_FIREBASE_PROJECT_ID",
  storageBucket: "EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  appId: "EXPO_PUBLIC_FIREBASE_APP_ID",
};

// KEY=VALUE lines, # comments and blank lines skipped, one pair of matching quotes removed.
export function parseEnvText(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const equals = line.indexOf("=");
    if (equals < 1) continue;
    let value = line.slice(equals + 1).trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0])) value = value.slice(1, -1);
    values[line.slice(0, equals).trim()] = value;
  }
  return values;
}

// The six web config values, validated. On failure, only the names are reported.
export function firebaseConfigFromEnvText(
  text: string,
): { ok: true; config: FirebaseConfig } | { ok: false; badNames: string[] } {
  const env = parseEnvText(text);
  const raw = Object.fromEntries(Object.entries(CONFIG_NAMES).map(([key, name]) => [key, env[name]]));
  const parsed = firebaseConfigSchema.safeParse(raw);
  if (parsed.success) return { ok: true, config: parsed.data };
  const badKeys = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
  return { ok: false, badNames: [...badKeys].map((key) => CONFIG_NAMES[key as keyof FirebaseConfig] ?? key) };
}

export type Expectation = "allowed" | "denied";
export type Attempt = { kind: "ok" } | { kind: "error"; code: string };

// One line: "PASS allowed", "PASS denied", or "FAIL <what happened>", then the label.
// A denial only counts when the server said permission-denied; any other error (a
// timeout, the network) is a FAIL, never a pass.
export function outcomeLine(label: string, expected: Expectation, attempt: Attempt): { pass: boolean; line: string } {
  if (attempt.kind === "ok") {
    return expected === "allowed"
      ? { pass: true, line: `PASS allowed  ${label}` }
      : { pass: false, line: `FAIL allowed but should be denied  ${label}` };
  }
  if (attempt.code === "permission-denied") {
    return expected === "denied"
      ? { pass: true, line: `PASS denied   ${label}` }
      : { pass: false, line: `FAIL denied but should be allowed  ${label}` };
  }
  return { pass: false, line: `FAIL ${attempt.code}  ${label}` };
}
