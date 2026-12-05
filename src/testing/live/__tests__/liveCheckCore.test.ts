import { firebaseConfigFromEnvText, outcomeLine, parseEnvText } from "../liveCheckCore";

const ENV = [
  "# comment",
  "EXPO_PUBLIC_BACKEND=firebase",
  'EXPO_PUBLIC_FIREBASE_API_KEY="test-api-key"',
  "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=test-project.firebaseapp.com",
  "EXPO_PUBLIC_FIREBASE_PROJECT_ID='test-project'",
  "EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=test-project.appspot.com",
  "",
  "EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456",
  "EXPO_PUBLIC_FIREBASE_APP_ID=1:123456:web:abc",
].join("\r\n");

describe("liveCheckCore (A3 live Rules check)", () => {
  it("parses KEY=VALUE lines, skipping comments and blanks and removing one pair of quotes", () => {
    expect(parseEnvText(ENV)).toMatchObject({
      EXPO_PUBLIC_BACKEND: "firebase",
      EXPO_PUBLIC_FIREBASE_API_KEY: "test-api-key",
      EXPO_PUBLIC_FIREBASE_PROJECT_ID: "test-project",
    });
  });

  it("builds a validated web config from the six values", () => {
    const result = firebaseConfigFromEnvText(ENV);
    expect(result).toEqual({
      ok: true,
      config: {
        apiKey: "test-api-key",
        authDomain: "test-project.firebaseapp.com",
        projectId: "test-project",
        storageBucket: "test-project.appspot.com",
        messagingSenderId: "123456",
        appId: "1:123456:web:abc",
      },
    });
  });

  it("reports only the names of missing or invalid values, never the values", () => {
    const broken = ENV.replace("EXPO_PUBLIC_FIREBASE_APP_ID=1:123456:web:abc", "EXPO_PUBLIC_FIREBASE_APP_ID=<script>").replace(
      'EXPO_PUBLIC_FIREBASE_API_KEY="test-api-key"',
      "",
    );
    const result = firebaseConfigFromEnvText(broken);
    expect(result).toEqual({ ok: false, badNames: ["EXPO_PUBLIC_FIREBASE_API_KEY", "EXPO_PUBLIC_FIREBASE_APP_ID"] });
    expect(JSON.stringify(result)).not.toContain("<script>");
  });

  it.each([
    ["allowed", { kind: "ok" }, true, "PASS allowed  x"],
    ["denied", { kind: "error", code: "permission-denied" }, true, "PASS denied   x"],
    ["denied", { kind: "ok" }, false, "FAIL allowed but should be denied  x"],
    ["allowed", { kind: "error", code: "permission-denied" }, false, "FAIL denied but should be allowed  x"],
    ["denied", { kind: "error", code: "timeout" }, false, "FAIL timeout  x"],
    ["allowed", { kind: "error", code: "unavailable" }, false, "FAIL unavailable  x"],
  ] as const)("expected %s, attempt %j -> pass %p", (expected, attempt, pass, line) => {
    expect(outcomeLine("x", expected, attempt)).toEqual({ pass, line });
  });
});
