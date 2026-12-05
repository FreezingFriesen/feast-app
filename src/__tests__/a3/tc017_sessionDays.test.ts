// A3 TC017 (N-15 30-day session, UC-10): session state at day 29, 30 and 31, with a fake
// clock and the login stored on day 0.
// Expected (CSV): day 29 logged in. Day 30 per the agreed boundary (documented). Day 31
// logged out and the token removed from secure storage.
// A3 revision (the agreed boundary, SessionPolicy.ts): 30 days or more is expired, so day
// 30 is logged out. A clock earlier than the login date is invalid and signs out.
import { createInMemoryAuthService } from "@/services/auth/inMemoryAuthService";
import { createInMemoryServer } from "@/services/backend/inMemoryServer";
import { createSecureSessionStore } from "@/services/session/SecureSessionStore";
import { createSessionGuard } from "@/services/session/sessionGuard";
import { createSessionPolicy } from "@/services/session/SessionPolicy";
import { createFakeConnectivity } from "@/testing/fakes/fakeConnectivity";
import { createMemorySecureKeyValue } from "@/testing/fakes/memorySecureKeyValue";

const DAY = 24 * 60 * 60 * 1000;
const LOGIN = Date.UTC(2026, 10, 1, 12, 0); // day 0
const CREDENTIALS = { email: "a3.session@example.com", password: "correct horse battery" };
const AUTH_KEY = "firebase:authUser:key:[DEFAULT]";

const statusOn = (day: number) => createSessionPolicy(() => LOGIN + day * DAY).evaluate(LOGIN);

async function signedInOnDayZero() {
  let time = LOGIN;
  const now = () => time;
  const server = createInMemoryServer({ connectivity: createFakeConnectivity().service, now });
  const auth = createInMemoryAuthService(server);
  await auth.signUp(CREDENTIALS);
  const memory = createMemorySecureKeyValue();
  const store = createSecureSessionStore(memory.store);
  const wiper = { wipe: jest.fn(async () => {}) };
  const guard = createSessionGuard({ auth, store, policy: createSessionPolicy(now), wiper, now });
  await guard.startSession();
  await store.authStorage.setItem(AUTH_KEY, "a3-token-placeholder");
  const sessionKeys = () => [...memory.items.keys()].filter((key) => key.startsWith("feast.session."));
  return { auth, guard, sessionKeys, setDay: (day: number) => (time = LOGIN + day * DAY) };
}

describe("TC017 session state changes at day 29, 30 and 31", () => {
  describe("SessionPolicy (isSessionValid)", () => {
    it("day 29: logged in (active)", () => {
      expect(statusOn(29).state).toBe("active");
    });

    it("day 30: expired (the documented boundary: 30 days or more)", () => {
      expect(statusOn(30).state).toBe("expired");
    });

    it("day 31: expired", () => {
      expect(statusOn(31).state).toBe("expired");
    });

    it("a clock earlier than the login date is invalid", () => {
      expect(statusOn(-1)).toEqual({ state: "invalid", reason: "clock_before_login" });
    });
  });

  describe("session guard with secure storage", () => {
    it("day 29: still signed in, the token is still in secure storage", async () => {
      const { auth, guard, sessionKeys, setDay } = await signedInOnDayZero();
      expect(sessionKeys().length).toBeGreaterThanOrEqual(2);
      setDay(29);
      expect((await guard.check()).state).toBe("active");
      expect(auth.currentUser()).not.toBeNull();
      expect(sessionKeys().length).toBeGreaterThanOrEqual(2);
    });

    it.each([30, 31])("day %p: signed out and every session key removed from secure storage", async (day) => {
      const { auth, guard, sessionKeys, setDay } = await signedInOnDayZero();
      setDay(day);
      expect(await guard.check()).toEqual({ state: "ended", reason: "expired" });
      expect(auth.currentUser()).toBeNull();
      expect(sessionKeys()).toEqual([]);
    });

    it("a clock set before the login date signs out", async () => {
      const { auth, guard, setDay } = await signedInOnDayZero();
      setDay(-1);
      expect(await guard.check()).toEqual({ state: "ended", reason: "clock_before_login" });
      expect(auth.currentUser()).toBeNull();
    });
  });
});
