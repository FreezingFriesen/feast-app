# Project Plan

Live document. Update it as decisions change and tick boxes as features are done.

## Overview
- **What:** Mobile app to store recipes, plan meals for the week, and generate
  grocery lists with estimated cost and nutrition.
- **Now:** Capstone prototype (PROJ 309), built by a team of 5.
- **Later:** One maintainer releases it as a paid app (monthly/yearly/lifetime
  subscription, 7-day free trial, no free version). Team members will sign IP
  releases.
- **Stack:** Expo (React Native), Firebase (Auth, Firestore, Security Rules,
  Cloud Functions). Prototype runs in **Expo Go**; move to a development build
  after the capstone.
- **Methodology:** Waterfall planning, then Scrumban execution. Teams for chat
  and task assignment. Daily: check Teams. Weekly: in-class scrum. Monthly:
  review/feedback session.

## Timeline
| Sprint | Length | Notes |
|---|---|---|
| 1 | 1 week | Foundations. No story needs to be fully complete. |
| 2 | 4 weeks | Not yet planned |
| 3 | 4 weeks | Not yet planned |

Each sprint also needs: updated documentation, a sprint progress report, and a
solution showcase.

## MVP features
IDs: `#n` = user story from the product backlog. `N-nn` = feature added during
planning (no backlog ID yet).

### Recipes
- [x] #1 Store recipes on the device
- [ ] N-01 Create, view, edit and delete recipes manually (each edit sets `updatedAt`)
- [ ] #8 Adjust serving size; ingredient amounts scale to match
- [ ] #5 Tag recipes by diet (e.g. keto)
- [ ] Tag recipes by Breakfast, Lunch, Dinner (For the mealplanner to search from, recipes can be tagged under multiple)
- [ ] #10 Sort/filter recipes by food restriction or allergy
- [ ] N-02 Search stored recipes by name
- [ ] N-03 Filter stored recipes by ingredients, diet, allergies, and high/low protein, fiber, etc.
- [ ] N-04 Filter by the user's profile restrictions **by default**, with a toggle to turn it off and a clear indicator while it is off

Status: recipes are stored in SQLite and survive a restart (#1). Editing is built
(N-01): each row in the recipe list has an edit button that opens `recipes/edit/[id]`.
It uses the same `RecipeForm` as New Recipe and saves through `RecipeRepository.update`
(on the phone first, synced later). An ingredient's `ingredientId` and `note`, which the
form doesn't show, are kept, and the `ingredientId` is dropped if the ingredient is
renamed, so it reads as unmatched. Leaving the edit screen doesn't ask before discarding
changes (needs Expo SDK 58, see Open items).

**Viewing (N-01) and the on-screen serving scaler (#8) are built.** Tapping a recipe in the
list opens `recipes/[id]`, a read-only screen laid out like mockup 04:
- **Opening it:**
  - The route param is checked with `recipeIdSchema` before anything is read. An invalid
    or deleted recipe shows "Recipe not found".
  - The screen reads the recipe again after every change, so an edit shows as soon as it's
    saved.
  - The "•••" menu has "Edit recipe".
- **Layout:**
  - A stat strip: total time (or "—"), the ingredient count, and the servings shown.
  - The ingredients with a − / + scaler (1 to 100, checked with `recipeServingsSchema`).
    Amounts use the grocery list's own `scaleQuantity` and `formatAmount`. The scaler is
    view only: never saved, and it resets when the screen closes.
  - Then the description, numbered steps, diet tags and notes.
- **Allergen notes**, from the same pure functions as the list:
  - "Contains: …" for the user's allergens, whether or not the list's filter is on.
  - "Couldn't check: …" when the user avoids any allergen.
  - "Tagged Vegan, but contains Milk" for any of the recipe's tags.
  - The same data notice as the list. Nothing while the profile or catalog is loading.
- The view is `buildRecipeDetailView` (`src/features/recipes/detail/`), pure and tested.

Still to do for N-01: delete (`remove`, a soft delete, is in the repository but no screen
uses it). N-01 and #8 aren't ticked until a person has checked the detail screen on a
phone:
- open a recipe from the list
- scale up and down
- Edit from the menu and come back (the change shows)
- an invalid ID as a deep link shows "Recipe not found"
- a milk allergy on a recipe with "Whole milk" shows "Contains: Milk"
- large text doesn't clip the stat strip or "Start cooking"

These checks unblock test cases TC026 and TC032 (detail screen) and TC027 to TC031 (scaler).

Filtering and sorting (#10, N-04, and the diet, allergy and meal type part of N-03) is
built on the Recipes tab. The Phase 2 hand check also runs in code, on the real
repositories and SQLite:
- `src/features/recipes/__tests__/recipeFilterHandCheck.test.ts` (`npm test`): the memory
  backend through `createAppServices`, every row of the decision table, and a restart
  offline.
- `src/testing/emulator/recipeFilter.emulator.ts` (`npm run test:backend`): sign up,
  download the ingredient data from Firestore, then airplane mode and a restart, with the
  profile filter still working from the phone's copy.

The meal planner's recipe picker (`meal-planner/pick-recipe`) applies the same allergy &
diet filter, with the same switch, "filter is off" indicator, hidden count, data notice and
row notes. It keeps its sections (recipes tagged with the slot's meal type first) and has
no Filters panel.

#10 and N-04 aren't ticked until it's merged and a person has checked the screens on a
phone: the switch and "Show them" on the Recipes tab and in the picker, the row notes,
large text, a screen reader (the picker reads each recipe's notes with its name), and the
"Set your allergies & diets" link opening with Back. Still to do for N-03: filters by
ingredient and by high or low protein, fibre, etc. The rules:
- **Allergens come from the ingredient catalog** on the phone. They're worked out from each
  ingredient row when the recipe is read (`assessRecipeAllergens`) and never stored. A
  listed allergen always counts, reviewed or not. A row with no valid match is "couldn't
  check", never "no allergens". A recipe is "fully checked" only when every row matched an
  ingredient whose allergens have been reviewed, which no recipe can be today.
- **Allergens the author marks** ("Contains these allergens" in the recipe form, stored in
  the recipe's `allergens`) are added to the catalog's and count the same way. Marking can
  only add warnings: an empty list means "none marked", and a marked recipe's unmatched rows
  are still "couldn't check".
- **The user's allergies and diets apply by default**, every time the app starts. Turning
  the filter off lasts only for this user with these restrictions, in memory, so it comes
  back on after a restart, for another user, or when the restrictions change. While it's
  off, the screen says so, and recipes with the user's allergens show "Contains: …".
- **Diets are AND**, and only the author's own tags count: an untagged recipe never
  matches. A tag the recipe's allergens contradict (`DIET_CONFLICTS`: vegan rules out milk,
  eggs, fish and shellfish; vegetarian fish and shellfish; dairy-free milk; gluten-free
  wheat) doesn't match. For the user's own diets, the row says "Tagged Vegan, but contains
  Milk". Ingredient diet tags are never used.
- **Allergens left out** (the profile's, or chosen under Filters) hide every recipe that
  contains one. Recipes with rows that couldn't be checked stay visible with
  "Couldn't check: …" (at most 3 names), unless "Also hide recipes with ingredients Feast
  couldn't check" is on.
- **Meal types are OR.** Sorts: Newest (the most recently edited), A–Z and Quickest (prep
  plus cook time, recipes with no time last).
- **The screen waits** (spinner) for the recipes, the profile and the first read of the
  catalog, so it never shows an unfiltered list as if it were filtered. If the profile
  can't load, it says so, offers Retry, and doesn't filter by it.
- **Counts and notices:** "N recipes hidden by your allergies & diets" with "Show them"
  (turns the filter off). A recipe hidden by the profile and a filter counts once, under
  the profile. While allergens are left out, a notice says the ingredient data hasn't
  downloaded yet, or that it hasn't been fully reviewed ("Always check labels").
- **View only:** the meal planner, grocery list and sync don't change. Filter choices are
  never stored.

### Meal planning
- [ ] #4 Weekly meal planner
- [ ] #17 Breakfast, Lunch and Dinner slots for each day
- [ ] N-05 Assign recipes to slots; move or remove them
- [ ] N-06 Estimated cost shown for the meal plan

Status: Month/Week planner UI, assign/move/remove and servings are built
(#4, #17, N-05). Entries are stored in SQLite and survive a restart (#1).
The recipe picker filters by the user's allergies and diets by default (#10, N-04; see
Recipes). N-06 is waiting on ingredient price data.

### Grocery lists
- [x] #6 Generate a weekly grocery list from the meal plan
- [ ] #18 Grocery list usable offline
- [x] N-07 Merge duplicate ingredients across recipes
- [ ] N-08 Combine units (cups vs grams) using ingredient density data
- [x] N-09 Scale quantities from serving-size changes (#8)
- [x] N-10 Check off items and add manual items
- [ ] N-11 Estimated cost shown on the grocery list

Status: the Grocery tab builds a list for a chosen week (this week by default, with
previous and next arrows) from the meal plan, on the phone, with no network:
- **#6, N-09:** each ingredient row is scaled to the planned meal's servings
  (`quantity × entry servings / recipe servings`). A meal whose recipe was deleted adds
  nothing, and the screen says how many were left out.
- **N-07:** rows for the same ingredient are merged by `ingredientId`, else by name
  (cleaned, lower-cased, spaces collapsed). "Egg" and "Eggs" stay separate.
- **N-10:** lines can be checked off (checked lines sink to the bottom), and items can be
  added by hand in a separate "Added by you" section. Both are stored per week in SQLite
  (migration 5), on this phone only.
- **N-08 (not ticked):** units in one family always combine (`1 cup + 250 ml = 500 ml`).
  Combining across families (cups with grams, pieces with grams) uses the ingredient
  catalog: the copy of Firestore's `ingredients` downloaded to the phone (see "Ingredient
  catalog" in Technical decisions). A row matched by `ingredientId` or its exact name or
  alias combines wherever that ingredient has `gramsPerCup` or `gramsPerPiece`. Rows with
  no match, or no conversion data, stay separate lines marked "can't combine without
  conversion data". Never a guessed total. Before the first download (a phone that has
  never been signed in online), the catalog is empty and nothing crosses families. Not
  ticked until the phone check: sign in on the `firebase` backend, sync, airplane mode,
  restart, and `1 cup flour + 100 g flour` is still one line.
- **#18 (not ticked):** everything runs on local data, but nobody has checked it in
  airplane mode on a phone yet.
- **N-11 (not ticked):** waits on price data.

Not built: cost, nutrition, grouping by aisle, sharing or exporting the list, custom date
ranges, syncing check marks and added items.

### Nutrition
- [ ] #3 Track nutrition / calorie intake
- [ ] N-12 Estimated nutrition values for ingredients and meals
  - Bundled static dataset, refreshed from the nutrition API (via server-side sync into Firestore) when online, cached on device for offline use
  - All API responses are validated before being stored

### Accounts and sync
- [ ] N-13 Sign up with email, unique username, and password
- [ ] N-14 Log in with email and password (requires being online)
- [ ] N-15 30-day sessions; session tokens in secure storage
- [ ] N-16 Password reset via email
- [ ] N-17 Delete account
- [ ] N-18 Add dietary restrictions (allergies, diets) to account info
- [ ] #19 Store recipes and app data on the account; restore on a new device
- [ ] N-19 Local-first sync: changes saved on device, synced to Firebase on reconnect, last edit wins

Status: The Account tab runs on either backend, chosen by `EXPO_PUBLIC_BACKEND`:
the in-memory fake (the default) or real Firebase Auth and Firestore. Done so far:
validation, interfaces, domain errors, the 30-day session, chunked secure token
storage, the SQLite profile cache and the composition root, plus:
- signed-out screens: the welcome screen, log in, sign up, forgot password, choose username
- signed-in page: a menu with Account Details (profile, session info, change
  password, delete account) and Allergies & Diets (dietary restrictions), plus the
  sync status card and log out
- delete account: re-authenticate, typed username, retry-safe deletion
- Firebase services, proven on the emulators by the same contract suite as the fake
  (`npm run test:backend`)

Sync (N-19, #19) is built: `createSyncService` in `src/services/sync/` replaces the stub.
It runs in the foreground when a user is signed in and online: at app start, after
sign in, when the connection comes back, 3 s after local changes, and on "Sync now".
Each run downloads recipes and meal plan entries (server reads only, paged), merges
them (last edit wins; a delete always wins), then uploads what changed on the phone.
A new phone restores everything with progress on the Account page. Recipes and meal
plans are proven on the in-memory backend and the emulators (`npm test`,
`npm run test:backend`); the real project checks are still to do. The profile
(dietary restrictions, N-18) still syncs only at sign up and sign in.

**An account is required (auth gate, N-14, N-15).** With no active session the app opens
on the full-screen welcome screen (`src/app/(auth)/welcome.tsx`, from mockup 05), and the
tabs don't exist:
- **Which screens:** `deriveAuthRoute` (`src/features/account/gate/authGate.ts`, pure and
  tested) picks `splash`, `welcome`, `username` or `app` from the signed-in user, the
  30-day session check and the profile. The root layout gives each group a
  `Stack.Protected` guard. The tabs need a session the check has confirmed for the
  signed-in user. Nothing about it is stored (no "logged in" flag).
- **Offline:** a saved session that's inside its 30 days opens the tabs with no network
  call. Only logging in and signing up need a connection; the welcome screen says so when
  offline.
- **At start:** the splash stays up until the first session check and the profile read
  finish, so neither the tabs nor the welcome screen flash.
- **Fails closed:** an expired session (day 30, per `SessionPolicy`), no session, or a
  check that throws shows the welcome screen. A check that throws also signs out (best
  effort) but never wipes. The expired message now shows (it used to be lost when the
  check's own sign out changed the user).
- **After log in or sign up**, the gate replaces the welcome screens with the tabs (or
  the username step), so Back can't return. While a log in, sign up or username save is
  running, the gate keeps its screen up (`holdWhile`), so a half-finished sign up doesn't
  flash the username step.
- **Username step:** an account with no username sees `choose-username` (with Log out)
  instead of the tabs until one is saved.
- **Log out and account deletion** land on the welcome screen, which also shows "Your
  account has been deleted", or "couldn't clear this phone" with Try again.
- **Deep links and Android Back:** a link to a screen that isn't available goes to the
  first allowed screen (`src/app/+not-found.tsx`).
- **Social buttons:** "Continue with Google / Facebook / Apple" are placeholders. They look
  like the mockup, say "coming soon" when pressed, and send nothing
  (`src/features/account/socialProviders.ts`).

Not ticked until a person checks the gate on a phone on both backends (see the Open item).

Nothing is ticked until a person confirms it on the real Firebase project (see "When
the Firebase project is connected" in Open items). Account tab phases:
3. signed-out UI (done)
4. signed-in UI (done)
5. delete account (done)
6. Firebase, Security Rules and rules tests (built and passing on the emulators; the
   checks on the real project are still to do)

### Offline
- [ ] N-20 Stored recipes, meal planning and grocery list generation all work fully offline

### UI / visual identity
- [ ] N-21 Apply the Feast brand UI to every screen (proposed ID, no backlog story yet)

Status: the design system is in `src/theme/` and `docs/DESIGN_SYSTEM.md`, and every
existing screen follows it and the mockups in `docs/design/mockups/`. Not ticked until
a person checks it on a phone (the header, sheets, modals, keyboard, large text and the
welcome gradient), and the splash and app icon on a preview build, since Expo Go doesn't
show them.

### Demo (tradeshow)
- [ ] N-22 Tradeshow demo build: guests install the real app from a QR code (proposed
  ID, no backlog story yet)

Status: the build config is in the repo, and the steps are in `docs/DEMO_BUILD.md`:
- `app.json` has the permanent ID `ca.feastapp.feast` on both platforms.
- `eas.json` has a `demo` profile: an Android APK, and iOS for TestFlight.
- `buildConfig.test.ts` guards both.

Guests sign up with their own accounts on a separate demo Firebase project, deleted after
the show; there is no shared demo account. Not ticked until the APK and the TestFlight
build have been installed and checked on real phones against the demo project.

## Later (post-MVP)
- Recipe import from outside the app: social media, email, photos of physical
  recipes (was #12). Imported content is untrusted and must be validated.
- Subscriptions: paid app with 7-day free trial. Status checked **server-side and
  in the app** (server is authoritative). Needs a development build.
- Recipe library: large built-in recipe database users can pick from and search.
  Kept in a separate collection from user recipes. A dedicated search service
  will be added when this starts (Firestore has no full-text search). Check
  recipe licensing/copyright.

## Technical decisions
- **Local-first storage.** Data lives in a local database on the device
  (e.g. `expo-sqlite`, works in Expo Go). Firebase is the sync and backup layer.
  The Firestore JS SDK's offline cache has historically not worked on React
  Native, so we do not rely on it. (Jasneet to re-verify in Sprint 1.)
- **Repository interfaces** wrap storage and Firebase so the SDK can be swapped
  after the capstone without touching screens.
- **Conflicts:** last edit wins via `updatedAt`. Use soft deletes (`deletedAt`).
  Client clocks can be wrong, so Security Rules should reject timestamps far in
  the future, and `updatedAt` may be set from the server on sync.
- **Sessions:** 30 days, enforced by storing the login date and signing out after
  30 days. Token in `expo-secure-store`. Firebase Auth persistence must be set up
  explicitly on React Native. SecureStore rejects ":" in keys and may reject values
  over about 2 KB, and Firebase's session has both, so it is stored through our
  chunked adapter (`src/services/session/chunkedSecureStorage.ts`), never AsyncStorage.
- **Allergens:** Health Canada's 11 priority allergens (`ALLERGENS` in
  `src/validation/recipeSchema.ts`), shared by recipes, profiles and the
  ingredient data.
- **Profile cache:** `expo-sqlite`, in place before the signed-in Account UI.
- **Connectivity:** `expo-network` (in Expo Go) behind `ConnectivityService`.
  Network errors from Firebase are also treated as offline.
- **Backend choice:** `EXPO_PUBLIC_BACKEND` = `memory` (default) or `firebase`, read
  only in `src/services/AppProviders.tsx`. Implementations are picked only in
  `src/services/createAppServices.ts`. The in-memory backend is a development fake
  that forgets everything on reload. Production builds refuse it, and unknown values
  are refused. `firebase` needs the six Firebase values in `.env.local` (see
  `.env.example`), or startup fails with `backend_not_configured`. With `memory`, the
  Firebase SDK never runs and nothing reads those values.
- **Firestore with no connection:** the SDK queues writes, and their promises stay
  pending forever, and list reads answer "empty" from its cache. So the services read
  from the server only, and every call checks the connection first and gives up after
  15 seconds, reporting `offline` (`src/services/firebase/firestoreCalls.ts`). Firestore's
  own offline storage stays off: SQLite is our local store. Claiming a username is a
  transaction, not a queued write: it goes straight to the server, and the SDK retries it
  at most 5 times.
- **Guardrails:** lint refuses the Firebase SDK outside `src/services/firebase/`, the
  six `firebase*.ts` services (the sixth is `firebaseRemoteIngredientSource.ts`),
  `src/testing/` and `firestore-tests/`, and `firebase-admin`
  outside `scripts/`. A test fails if an `EXPO_PUBLIC_` name appears beyond the seven
  in `.env.example`.
- **Domain errors:** expected failures are typed results. Anything an implementation
  throws is a `DomainError` (`src/services/domainErrors.ts`): a plain `Error` with a
  `code`, not a subclass. Screens never see Firebase error codes.
- **Local database:** `expo-sqlite` (`feast.db`). The schema lives in
  `src/storage/migrations.ts` as numbered, constant SQL migrations: 1 `profiles`,
  2 `recipes`, 3 `meal_plan_entries` (#1), 4 `sync_meta` (N-19), 5 `grocery_checks` and
  `grocery_manual_items` (N-10, local only), 6 `ingredients` and `ingredient_meta` (N-08,
  the ingredient catalog's copy), 7 `recipes.allergens` (#10, the allergens the author
  marks; existing rows get `'[]'`). Lists are stored as JSON text, length-capped
  before parsing, and every row read back is validated with the stored-record schemas
  (`storedRecipeSchema`, `storedMealPlanEntrySchema`, `storedManualGroceryItemSchema`); a
  row that fails reads as missing. The same repositories are used with both backends.
- **Sync hooks:** recipes and meal plan entries have a `dirty` column
  (1 = changed on this phone and not uploaded). Both repositories add `Syncable`
  (`src/repositories/Syncable.ts`): `listPending(limit, after?)` (dirty records, deleted
  ones included, oldest edit first, with a cursor so refused records never block the
  rest, as `{ id, data }` where `data` is exactly the Firestore document), `pendingCount`,
  `markSynced(id, updatedAt)` (only if `updatedAt` still matches, so an edit made during
  an upload is uploaded next time) and `mergeIncoming`. Merging: **a delete always
  wins** (a deleted copy replaces a live one however old it is, and a deleted record is
  never brought back, matching the Rules, which never let a deleted document go live
  again); otherwise last edit wins and a tie keeps the local copy. Edits never move
  `updatedAt` backwards, and SQLite edits are written only if the row is still the one
  that was read, so a download landing mid-edit isn't lost.
- **Sync engine (N-19, #19):** `src/services/sync/createSyncService.ts` (status, triggers,
  one run at a time) and `syncRun.ts` (one run). The server side is behind
  `RemoteContentStore` (`src/services/userData/`): Firebase and in-memory, both held to
  the same contract suite, which also runs on the emulators against the real Rules.
  - Download before upload (the Rules refuse an upload over a newer server copy).
    Downloads read from the server only, ordered by `updatedAt` then document ID, 500 a
    page, continuing with a cursor, so hundreds of records with the same `updatedAt`
    can't loop. Every document is validated by `mergeIncoming`; bad ones are skipped
    and counted.
  - The high-water mark is the newest `updatedAt` the server returned (never the phone's
    clock), saved after each page. Each download starts **1 hour before it**
    (`DOWNLOAD_OVERLAP_MS`), because `updatedAt` comes from phone clocks and a phone whose
    clock is behind can upload changes that look older than ones already downloaded.
  - Uploads are re-validated, built from the key lists in `remoteDocuments.ts` (copied
    from `firestore.rules`: no `id`, no local fields, no `undefined`), and written 100 at
    a time. A batch the Rules refuse is retried one record at a time, so one refused
    record fails alone; it stays pending and is reported ("N changes couldn't be synced").
  - `sync_meta` holds the owner uid, both high-water marks and the last sync time. Data
    made while signed out belongs to nobody and the first user to sign in adopts it.
    Another account's data is never merged or uploaded ("This phone has another account's
    data"). The log out wipe clears `sync_meta` too.
  - `stop()` cancels the run in progress, waits for it, and pauses sync until a
    different user signs in. Log out calls it before signing out; account deletion calls
    it right before deleting the content. Every write a run makes (local or remote) first
    checks that the user and run are still current. `deleteAll` first waits for writes
    the SDK still has queued.
  - Log out runs a best-effort sync (at most 10 s) before the prompt, which then says how
    many changes aren't backed up.
- **Web build:** `web.output` is `single` in `app.json`, not `static`. With `static`,
  the SDK 57 dev server fails with "Worker chunk not found" because it can't bundle
  expo-sqlite's web worker. `metro.config.js` adds `.wasm` as an asset type for the
  same worker. Try `static` again after an Expo upgrade if static web pages are ever
  needed.
- **Theme (N-21):** the design system lives in `src/theme/` (colour roles, contrast,
  typography, layout, navigation options) and is explained in `docs/DESIGN_SYSTEM.md`.
  - Colour literals outside `src/theme/` fail lint (`no-restricted-syntax` in
    `eslint.config.js`).
  - `contrast.test.ts` checks every colour pair the app draws; `appConfig.test.ts`
    keeps `app.json`'s colours equal to the tokens.
  - **Light only** (`userInterfaceStyle: "light"`): no mockup is dark and nothing
    handles dark mode.
  - White screens with cream chrome, as in the mockups, and the system font until Alex
    confirms the brand fonts.
  - Headers are our own `AppHeader` (rounded cream bar), except the two modals, which
    keep the native header.
- **Login by email**; username is a unique display name stored in a `usernames`
  collection.
- **Marked allergens (#10):** a recipe's `allergens` are the allergens its author marks.
  - `recipeSchema` defaults the list to `[]`. `storedRecipeSchema` also refuses duplicates
    and reads a record without the field as `[]`. In SQLite it's a JSON column (migration 7,
    `NOT NULL DEFAULT '[]'`), and a row whose list can't be read reads as missing, never as
    "none marked". Uploads include it through `REMOTE_DOCUMENT_KEYS`; the Rules already
    checked it (`validChoices`: the 11 allergens, no duplicates).
  - `RECIPE_SCHEMA_VERSION` stays 1. The field is optional in the Rules and defaults to
    `[]` on every device, so a document without it is still a valid version-1 recipe that
    means "none marked". Raising the version would need a Rules change, and copies of the app
    that expect version 1 would then skip every recipe edited on a newer phone. The cost: a
    copy from before #10 drops the field when it re-uploads an edit (see Known limits of the
    recipe filter). No app has been released, so only the team's own copies are affected.
- **Grocery list (#6, N-07 to N-10):** derived, never stored. The engine is pure
  functions in `src/features/grocery/`:
  - `generateGroceryList` takes the week's entries, recipes by ID and an injected
    `IngredientCatalog` (`src/repositories/IngredientCatalog.ts`).
  - Amounts are added at full precision in a base unit (g, ml, piece, pinch) and rounded
    only for display (2 decimal places; a positive amount never shows as 0, it shows
    "< 0.01").
  - Units: every constant is in `units.ts`. **The cup is 250 ml** (Canadian metric; 15 ml
    tbsp, 5 ml tsp), so Edwin's `gramsPerCup` must use a 250 ml cup (to confirm with
    him).
  - Which unit a line shows: if every row shares a unit it's kept (`2 lb + 1 lb = 3 lb`).
    Mixed units in a family show g or ml, switching to kg or l at 1000. A cross-family
    merge shows mass. Rows that can't be converted stay separate lines, marked.
  - A line's key is its group key (`id:…` or `name:…`) plus its unit family, so a check
    mark stays when the amount changes.
  - The catalog is the phone's copy of the ingredient data (see "Ingredient catalog"
    below), read through `useIngredientCatalog()`. Every match is re-checked with
    `catalogMatchSchema`.
  - `GroceryRepository` (in-memory and SQLite, same contract) caps each week at 100
    added items and 10,500 check marks (the most lines a week can have). Inputs are
    checked with `src/validation/groceryItemSchema.ts`, and the week must be a Monday.
- **Nutrition/price data:** API key stays server-side. A script or Cloud Function
  pulls from the API, validates, and writes to Firestore. The app only reads
  Firestore and caches it.
- **Ingredient import:** `npm run import:ingredients -- <file.csv> --dry-run` checks a
  CSV with no credentials or network. `--write` does the import, and refuses a key inside
  the repo. The script never opens the key: the Firebase admin library reads it from
  `GOOGLE_APPLICATION_CREDENTIALS`. Exactly three known spellings are corrected first
  (`lbs`, `tree nuts`, `peanut`), and each fix is printed; `ingredientSchema` stays strict
  and rejects them if given them directly. Columns the schema doesn't have are named and
  ignored. A missing `allergens_reviewed` column means false. The report also lists every
  name or alias that belongs to more than one ingredient (the app matches those to none
  of them), so the data can be fixed; it never changes them.
- **Ingredient catalog (N-08, and the allergen data for #10, N-03, N-04):** the app keeps
  a validated copy of Firestore's `ingredients` in SQLite and serves it through
  `IngredientCatalog`, offline and signed out included.
  - **Pieces:** `RemoteIngredientSource` (`src/services/ingredients/`: Firebase and
    in-memory, one contract suite, also on the emulators against data written by the real
    import command); `IngredientRepository` (SQLite and in-memory, one contract suite);
    `IngredientCatalogStore` (what `Repositories` holds; `useIngredientCatalog()` reads it
    with `useSyncExternalStore`, and `useIngredientCatalogStatus()` reads its `getStatus()`:
    `loading` until the first read of the phone's copy finishes, then `empty` or `ready`);
    `findCheckedMatch` (`src/repositories/checkedCatalogMatch.ts`, the one checked lookup the
    grocery list and the recipe filter share); `createIngredientRefresh` (the download). The in-memory
    backend serves a 10-row made-up list (`sampleIngredients.ts`, identical to
    `scripts/__fixtures__/ingredients-catalog.csv`).
  - **When it downloads:** at app start, after sign in and when the connection comes back,
    if signed in, online and the copy is over 24 hours old (or missing, or dated in the
    future); and on "Sync now", forced. One run at a time. It is separate from the sync
    engine: a read-only snapshot of shared data, not the user's content.
  - **How:** pages of 500 ordered by document ID, at most 10 pages and 2,000 documents.
    Each document's ID must match the ID pattern, and the document is validated with
    `storedIngredientSchema` (the ID set last, so a body can't claim another). Repeated IDs
    count as skipped.
  - **Swap rule (fail closed):** the copy is replaced only when the download finished,
    at least one document is valid and no more than 10% were skipped. Otherwise the old
    copy stays. A bad or partial download never wipes a good copy.
  - **Atomic swap without a transaction:** `SqlDatabase` has no transaction call, and
    expo-sqlite's `withTransactionAsync` isn't exclusive (another repository's write at the
    same moment would run inside it and be undone by a rollback). So rows carry a
    `generation`. A new copy is inserted as the next generation in one statement, then one
    statement switches `ingredient_meta` to it, then the old rows are deleted. Reads are one
    statement that only sees the current generation.
  - **Clock:** `ingredientSchema` refuses a `priceCollectedAt` in the future by the
    phone's clock, which would refuse valid data on a phone whose clock is behind.
    `storedIngredientSchema` (downloads and reads) drops only that check; the import keeps
    the strict one.
  - **Not wiped:** log out and account deletion leave the copy. It's shared reference
    data, not personal data, and the next user on the phone still has it offline.
  - **Matching:** the row's `ingredientId` if valid and known, else the exact
    `normaliseName` of its name against each ingredient's name and aliases. A name or alias
    shared by two different ingredients matches nothing. No fuzzy, plural or substring
    matching ("peanut butter" is never "butter").
  - **Shown:** one muted line on the Account page's Sync card, "Ingredient data: updated
    Nov 19", once a copy exists. Matches carry `allergens`, `allergensReviewed` and
    `dietTags`; the recipe filter (#10, N-04) uses `allergens` and `allergensReviewed`.
    `allergensReviewed` false means "allergens unknown", never safe.
  - **Checked once per snapshot:** `findCheckedMatch` checks every match with
    `catalogMatchSchema` and treats a failed check, or a `find` that throws, as no match.
    A match that is frozen (with frozen lists), as `buildIngredientCatalog` hands out, is
    checked once and the result kept in a `WeakMap`, because the recipe filter looks up tens
    of thousands of rows (1,000 recipes × 50 rows run in about 100 ms in Jest).
  - **No bundled seed file:** a first launch that is signed out or offline has no catalog
    and behaves as before. Sign in needs a connection, so the first signed-in launch
    downloads it.
- **Test tooling for CPRG305 Assignment 3 (test execution):** none of it ships in the app.
  - `src/__tests__/a3/`: one Jest file per A3 unit case (TC006 to TC018) and the
    component timing case TC083.
  - `npm run seed:test-data` (`scripts/seedTestData.ts`): writes numbered recipes
    (`a3_recipe_0001` …), meal plan weeks and three fixtures into one account with the
    admin SDK. Dry run by default; `--write` needs `--expect-project`, which must match
    the key's project, and refuses a key inside the repo. Only missing IDs are written.
    Options are an allowlist (`src/validation/seedArgsSchema.ts`); the documents come
    from a pure builder (`src/testing/seed/`) that validates each one like a download.
  - `src/testing/live/liveRulesCheck.ts`: the Rules allow and deny cases, run by a person
    against the real project as two test accounts (`A3_USER_A_*`, `A3_USER_B_*`). It
    touches only `a3_rules_` documents and removes them.
  - `npm run verify:test-data` (`scripts/verifyTestData.ts`): read only. Prints one JSON
    summary of an account (`--email`, `--expect-project`): per collection the total, live,
    soft deleted, invalid (what a phone would skip) and documents with keys the Rules don't
    allow, plus duplicate live titles and meal slots. Optional lookups: `--recipe-title`,
    `--title-prefix`, `--notes-prefix`, `--entry <date>:<meal>`, `--username` and
    `--ingredients-count`. `--uid-file` (outside the repo) remembers the account's user ID
    under an email hash, so a run after the account is deleted can still check that
    nothing is left. Never prints the email, the user ID or the project ID. Options are an
    allowlist (`src/validation/verifyArgsSchema.ts`).
  - All three are proven on the emulators (`npm run test:backend`).
  - `.maestro/`: Maestro flows (one per device case, `tcNNN_*.yaml`, plus `setup/`,
    `subflows/` and `continuations/`) that drive the app in Expo Go on an Android
    emulator against a Firebase project. No secrets in the files: emails and passwords
    come in with `-e` at run time. The order, the test data and the expected results
    worked by hand are in `.maestro/README.md`. Run by a person or a runner on the
    emulator, not by `npm test`.
- **Dev build later:** after the capstone, switch to React Native Firebase and an
  EAS development build; add payments.
- **Demo build (N-22):** a standalone release build of the same Expo Go-compatible code
  (no development build, no new native libraries). Steps in `docs/DEMO_BUILD.md`.
  - `eas.json` profile `demo`. Android is `internal` + `apk` (direct install). iOS is
    `store`, for a TestFlight public link: an internal iOS build only installs on
    registered devices.
  - The backend is chosen in `eas.json` (`EXPO_PUBLIC_BACKEND=firebase`, since release
    builds refuse `memory`). The six Firebase values for a separate demo project live
    only in the EAS `preview` environment, never in the repo. `buildConfig.test.ts`
    fails if `eas.json` holds any other build variable.
  - Build numbers are kept by EAS (`appVersionSource: "remote"`, `autoIncrement`), so
    `app.json` has no `buildNumber` or `versionCode`.
  - `usesNonExemptEncryption: false` (HTTPS only). `expo-secure-store` runs with
    `faceIDPermission: false`, because the app doesn't use biometrics.

## Data model (draft)
```
users/{uid}
  email, username, dietaryRestrictions[] (allergies, diets), createdAt

usernames/{usernameLowercase}      // doc id enforces uniqueness
  uid

users/{uid}/recipes/{recipeId}
  title, servings
  ingredients[]: { ingredientId, name, quantity (number), unit (enum), note?, rawText? }
  steps[]
  dietTags[], allergens[]          // allergens = what the author marks (#10). Optional:
                                   // missing means none marked, never allergen-free.
                                   // Catalog allergens are worked out when read, never stored.
  source?: { type: "url"|"social"|"email"|"photo"|"manual", name?, url?, importedAt? }
  createdAt, updatedAt, deletedAt?
  schemaVersion

users/{uid}/mealPlanEntries/{entryId}  // one recipe in one slot; recipe ID + servings, never a copy
  date ("YYYY-MM-DD", 2000-01-01 to 2100-12-31)
  mealType (breakfast | lunch | dinner)
  recipeId (^[a-z0-9_-]{1,100}$), servings (int 1-100)
  createdAt, updatedAt, deletedAt?
  schemaVersion
  // One doc per entry so last-edit-wins works per entry, not per week.
  // Max 10 live entries per date + mealType (repository check).
  // Limits live in src/validation/mealPlanSchema.ts; mirror them in Security Rules.
ingredients/{ingredientId}         // shared reference data
  name, pricePerUnit, nutritionPer100g, densityGramsPerCup, dietTags[], allergens[]
  // Today: exactly ingredientSchema's fields minus id (the import writes them).

libraryRecipes/{recipeId}          // LATER; separate from user recipes
```
Grocery lists, meal plan cost and nutrition totals are **derived**, not stored.

On the phone (SQLite, migration 6), the ingredient catalog's copy:
```
ingredients (generation, id, data)  // primary key (generation, id); data = the validated
                                    // ingredient as JSON, without id
ingredient_meta (key, value)        // keys: generation (the current copy), fetched_at, count
```

## Sprint 1 (1 week)
**Goals**
1. Basic app framework with the major pages initialized
2. Database decision: Firebase (structure designed this sprint)
3. Initial visual identity (logo, general visual direction)
4. Basic UI/UX of the major pages (recipes, meal planning, grocery list): scroll,
   navigate between pages, manually create a basic recipe

**Stories touched** (none expected to be complete): #1, #4, #18

**Who**
- Levi & Zane: coding and UI (Expo setup, major pages, navigation, basic recipe creation)
- Alex: finalize logo and general visual direction
- Edwin: pricing data and a list of common ingredients (include nutrition,
  density, diet/allergen tags where possible)
- Jasneet: structure the Firebase database; confirm offline behavior in Expo Go

**Tasks**
- [ ] Create GitHub repo, add all team members
- [ ] Initialize Expo app and major pages
- [ ] Agree the ingredient data format (Jasneet, Edwin, Levi, Zane)
- [ ] Design Firestore structure and draft Security Rules
- [ ] Logo and visual direction approved by the team
- [ ] Basic navigation and scrolling on all major pages
- [ ] Very basic manual recipe creation

## Sprint 2 (4 weeks)
To be planned.

## Sprint 3 (4 weeks)
To be planned.

## Open items
- Choose the nutrition API and confirm its terms.
- Define the ingredient data format (feeds cost, nutrition, unit conversion,
  diet/allergen tags and filters).
- Edwin's CSV: `ingredients_list_v6.csv` dry-ran to 200 valid, 0 skipped, 0 warnings and
  was imported to the real project on Nov 19, 2026 (200 documents). Still to do:
  - Decide whether the `Substitutes` column becomes a field. Today it's ignored, and
    adding it is a data model change. It also refers to row numbers, not IDs.
  - Every row has `allergens_reviewed` false, because the column isn't in the file, so
    the app must show "allergens unknown" until a second person reviews them (the testing
    strategy requires a review of 100% of allergen cells).
- Data issues for Edwin to check in v6 (the app doesn't correct or guess at any of them):
  - Allergen cells to check against the product labels (possible health risk):
    - Soy sauce and light soy sauce usually contain wheat (only soy is listed).
    - Lactose-free sour cream is still a milk product (no allergen listed, and it's
      tagged `vegan`).
    - Imitation crab (pollock) usually contains wheat and eggs, and sometimes shellfish.
    - Margarine, honey mustard and the sausages may contain milk, eggs, wheat or soy. The
      balsamic and red wine vinegars may contain sulphites.
  - Canned corn (calories about double normal) and canned black beans (about half of the
    other beans) need checking against their labels.
  - Diet tags don't stack (vegan items aren't also tagged vegetarian or pescatarian), and
    `gluten_free`, `dairy_free` and `keto_friendly` aren't used anywhere.
  - Rice flour has the alias "gluten free flour", which would match a store-bought
    gluten-free blend.
  - Milk's `gramsPerCup` is 240, which looks like a 237 ml US cup; the app's cup is 250 ml.
    Confirm which cup every `gramsPerCup` uses.
  - Run the dry run again after changes: it now lists any name or alias shared by two
    ingredients.
- Decide whether local data is wiped on logout (shared devices).
- Account defaults to confirm, all in `src/services/account/accountDecisions.ts`:
  log out wipes local data after confirmation; session expiry signs out but keeps
  local data; email verification is shown but doesn't block use; username change
  only in the optional last phase.
  - Wiping on log out deletes changes that haven't synced (refused ones, or anything
    made offline). Log out syncs first when it can, and the prompt says how many will be
    lost.
- Local recipes and meal plans aren't tied to an account by a column (no `uid`); sync
  records the owner in `sync_meta` instead. If a second account signs in without the wipe
  (e.g. after a session expiry), it still sees the first account's data on the phone,
  but nothing syncs until log out clears it.
- Known limits of sync (N-19):
  - A phone clock more than 5 minutes fast makes records the Rules refuse. They upload
    once real time catches up (and are reported until then). A phone clock more than
    1 hour slow can make changes other phones never download (past the overlap window).
  - A tie (two phones editing the same record in the same millisecond) leaves each phone
    with its own copy.
  - Tombstones (deleted records) stay on the server and phones forever; nothing removes
    them yet.
  - The `memory` backend makes a new uid on every reload, so after a reload its local
    recipes read as "another account's data" until log out.
  - Log out can wait for one network call (at most 15 s) if a sync is in the middle of one.
  - After an account deletion that fails part way, sync stays paused until the user signs
    in again or restarts the app.
  - Restore progress is shown on the Account page only; other screens fill in as records
    arrive.
  - `mergeIncoming` for meal plans doesn't apply the 10-entries-per-slot limit (the
    server doesn't either; refusing a download would leave phones with different plans),
    so a slot can end up with more than 10. Its entries can still be edited, but nothing
    more can be added or moved in.
  - A pending row that fails validation (a corrupted or tampered database) is never
    uploaded and stays pending, so `pendingCount` never reaches 0 while it is there.
  - Removing a recipe doesn't remove the meal plan entries that use it. They show as
    "Recipe unavailable" and can still be removed. A download can also bring an entry
    before its recipe, which looks the same until the recipe arrives.
- Known limits of the grocery list (#6, N-10):
  - Check marks and added items are stored on the phone only and aren't synced. A new
    phone rebuilds the list from the synced recipes and meal plans, but starts with no
    check marks or added items. Log out and account deletion wipe them, and the log out
    prompt doesn't mention it yet (it only mentions recipes and meal plans).
  - Rows the catalog doesn't match (no copy downloaded yet, a name that isn't an
    ingredient's name or alias, or an ambiguous one) are matched by name or
    `ingredientId` only, and rows in different unit families are listed separately.
  - No plural matching: "Egg" and "Eggs" are two lines unless the catalog lists one as the
    other's alias (e.g. an egg ingredient with the alias "eggs").
  - The 250 ml cup is a choice (Canadian metric). A US cup is about 237 ml, so a recipe
    written in US cups is off by about 5% when combined with millilitres.
  - A check mark belongs to a line's key. If the key changes (the catalog starts matching
    a row by ID once its copy is downloaded, or a merge changes the line's unit family),
    that line shows as unchecked.
    Check marks for lines that are no longer on the list stay stored (up to the cap) and
    come back if the line returns that week.
  - `ingredientRowSchema` doesn't check `ingredientId` against the ID pattern, so the list
    ignores an `ingredientId` that isn't a valid ID and matches that row by name.
  - A decimal comma ("1,5") in the amount box is refused as "Enter a number", the same as
    in the recipe form.
- Known limits of the recipe filter (#10, N-04):
  - Name matching is exact (no fuzzy or plural matching), so many rows people type show
    "Couldn't check": against the real v6 data even "Flour" doesn't match ("All-purpose
    flour", aliases "plain flour" and "white flour"). The form has no ingredient picker to
    set `ingredientId`; adding one is the next step and would raise match rates a lot.
  - Every v6 ingredient has `allergensReviewed` false, so no recipe is "fully checked" and
    the "not fully reviewed" notice shows whenever allergens are left out.
  - Allergens Edwin's data doesn't list can't be caught (e.g. the wheat usually in soy
    sauce, the milk in lactose-free sour cream). See "Data issues for Edwin" above.
  - Marking allergens on a recipe doesn't make its unmatched rows checked: "Hoisin sauce"
    stays "Couldn't check" even when the author marked soy. An empty list means "none
    marked", never "allergen-free".
  - A copy of the app from before marked allergens (#10) drops the field when it uploads
    an edit, because its schema doesn't know it. Everyone on the team must update before
    marking allergens. No app has been released, so there are no old copies outside the
    team (see "Marked allergens" in Technical decisions).
  - The recipe picker's switch is its own: the filter starts on every time the picker
    opens, even if it's off on the Recipes tab (the safe direction).
  - The picker is a popup, and switching tabs from a native popup isn't reliable, so its
    next steps ("Set your allergies & diets", "Log in", "Finish setting up") say "on the
    Account page" instead of linking there.
  - The filter is view only: a recipe already in the meal plan, or on the grocery list,
    stays there even if it contains the user's allergens.
  - "Newest" sorts by `updatedAt`, so it really means "most recently edited".
- Known limits of the recipe detail screen (N-01, #8):
  - No recipe photos: a cream panel with the Feast "F" stands in. A photo field would be a
    data model, validation, Rules and storage change.
  - No difficulty field, so the stat strip shows "Ingredients" where the mockup has
    "Difficulty".
  - "Start cooking" scrolls to the steps and moves the screen reader there. There's no
    step-by-step cooking mode yet (to decide).
  - No ingredient swap icons, and no Delete (the delete flow isn't built).
  - The scaled servings aren't saved, and the meal planner keeps its own servings per meal.
- Re-authenticating (e.g. to change password) doesn't restart the 30-day session
  on the device. The planned server-side `auth_time` check would restart it, so
  the device is stricter. Decide whether re-authentication should count as a new
  login.
- Data model for `users/{uid}`: store `dietaryRestrictions` as
  `{ allergens[], diets[] } | null` (null = not set yet, empty lists = none), and
  don't store `email` there (Firebase Auth holds it; a copy goes stale).
- Firebase user IDs contain capitals, so they don't match the CLAUDE.md ID rule.
  They use `UID_PATTERN` (`^[A-Za-z0-9]{1,128}$`) instead.
- The live username check runs before sign-in, so `usernames/{name}` needs `get`
  (not `list`) for signed-out users, which reveals the uid behind a username. The
  alternative is a Cloud Function.
- Cloud Functions need the Blaze (paid) plan. Account deletion (N-17) runs from the
  app for the capstone (`src/services/account/AccountDeleter.ts`). Order:
  1. re-authenticate
  2. the user's synced content
  3. release the username
  4. the `users/{uid}` profile (after the username, so a retry can still find the name)
  5. the auth account
  6. wipe the phone

  Every step is safe to repeat, so a failed deletion is simply run again. When the
  project moves to Blaze, add a server-side cleanup (an auth `onDelete` trigger or
  the "Delete User Data" extension) so data is removed even if the app is closed
  part way through.
- Deleting an account is only offered once it has a username. An account whose
  sign up stopped half way has to choose a username first.
- Decided (Nov 23, 2026): Recipes, Meal Planner and Grocery List require being signed in
  (the auth gate). Consequences:
  - Login needs a connection, so a phone that has never signed in, or whose session
    has expired, can't open the app offline. An expired session keeps local data
    (`accountDecisions.ts`), but it can't be reached until the user logs in online.
  - The `memory` backend forgets the session on every reload, so every reload shows
    the welcome screen.
  - Recipes made while signed out on an older build stay on the phone. Sync gives
    them to the first account that signs in there (`sync_meta`); logging out wipes them.
  - The recipe filter still handles `signed_out` and `needs_username` (pure code with
    tests), though the tabs never show either now.
- Social sign-in buttons on the welcome screen are placeholders only (work in progress):
  no SDK, no OAuth, no network calls. Real social sign-in needs native modules and a
  development build.
- Phone check for the auth gate, on both backends:
  - fresh install → welcome; log in → Recipes; kill and reopen → Recipes with no welcome flash
  - airplane mode and reopen → Recipes; log out → welcome
  - Android Back on the welcome screen leaves the app (it never reaches the tabs)
  - `feastapp:///recipes/x` while signed out → welcome
  - each social button shows its "coming soon" message
- When the Firebase project is connected (Account Phase 6), a person must check these
  on a real phone and the real project. The emulator tests can't show them. Set
  `EXPO_PUBLIC_BACKEND=firebase` and the six Firebase values in `.env.local`.
  1. **Sessions:** log in, restart the app, and you're still logged in. If you're logged
     out on every launch, Firebase couldn't use the secure storage. On iOS, an uninstall
     and reinstall may bring back the old session, because keychain data can survive
     (no install marker is built yet).
  2. **SecureStore token size:** the real session fits the chunked storage on iOS and
     Android, with no size warnings, and logging out removes every
     `feast.session.auth.*` key.
  3. **Deployed rules:** deploy `firestore.rules` (a person does this, not a script), then
     re-check on the live rules that a 500-emoji description is accepted and 501 is
     refused. Zod counts code points; in the emulator, Rules `size()` counts UTF-16 units
     (an emoji is 2), so text lengths use a regex (`validText`).
  4. **Account deletion:** on the real project, deleting an account leaves nothing in the
     console (`users`, `usernames`, `recipes`, `mealPlanEntries`, the Auth user), and the
     email and username can be used again. The real project enforces "recent login"; the
     emulators don't.
  5. **Restore on a new device:** log in on a second phone: the profile, recipes and meal
     plans all download, with "Restoring your data… N of M" on the Account page. Edit on
     each phone and check the other gets it after "Sync now".
  6. **Real behaviour the emulators can't show:** turn on email enumeration protection
     and a minimum-8 password policy in the console, then check that a wrong password and
     an unknown email give the same message, password reset gives the same answer, the
     reset and verification emails arrive, and too many wrong passwords shows the
     rate-limit message.
  7. **Sync offline:** in airplane mode, add and edit recipes and meal plans: everything
     works, and the Account page shows "Offline" with the number of changes waiting.
     Turn airplane mode off: they upload by themselves and the count drops to 0.
  8. **Synced documents in the console:** under `users/{uid}/recipes` and
     `mealPlanEntries`, each document has only the allowed fields (no `id`, no `dirty`),
     and a deleted recipe is still there with `deletedAt` (a tombstone).
  9. **Download query:** the first sync on the real project runs without a "needs an
     index" error (it orders by `updatedAt` and the document ID).

  Already passing on the emulators, no need to repeat: every rule path
  (`npm run test:rules`), and the contract suites plus the two-accounts race, full
  deletion with a retry after a failure at each step, 1,200-recipe delete, and sync:
  restore on a second phone, edits both ways, a delete, 1,200-record restore and a
  refused future timestamp (`npm run test:backend`).
- Known limits of the Firebase services:
  - A phone clock more than 5 minutes fast can't claim a username. The rules refuse the
    future timestamp. The app then checks who holds the name: "name taken" only if another
    user does, otherwise a general error.
  - A claim that timed out isn't queued, but the SDK may still be retrying it for a few
    seconds, so it can still land. The user may get the name after all, and the next
    profile refresh picks that up. If the connection drops after the claim reached the
    server, the retry sees the user's own claim and reports "name taken"; the profile
    refresh corrects that too.
  - Email-verified status only updates on the next sign-in. `AuthService` has no reload.
  - The planned 30-day `auth_time` check isn't in the rules, so sessions are limited on
    the phone only.
  - Skipped on the emulators, run in memory only (no fake clock or forced failures there):
    the nine contract tests listed in `src/testing/contracts/firebaseHarness.ts`.
- Security Rules can't check the items inside a list (no loops), so for recipes they
  check only each list's type and size. Not checked on the server: each ingredient
  row (keys, name, quantity, unit, note, ingredientId), each step's length, `cleanText`
  on free text (NFC, control and invisible characters, trim), and the 10-entries-per-slot
  meal plan limit. A modified app could store a bad ingredient row or step, but only
  in its own account, and every device validates downloads before using them. This
  item is the full list (`firestore.rules` no longer repeats it). A Cloud Function (Blaze plan) could
  check them on the server later. No data model change is planned for this.
- The recipe Rules accept an optional `allergens` list. Since #10 it holds the allergens the
  author marks (`recipeSchema`, `storedRecipeSchema`, migration 7). `source` in the data
  model isn't in `recipeSchema`, so the Rules refuse it until recipe import is built (the
  ingredient row's `rawText` isn't in `ingredientRowSchema`, and rows aren't checked by the
  Rules).
- Design questions for Alex (N-21; the full list is in `docs/DESIGN_SYSTEM.md`):
  - Is cream `#FFF2E9` official? Are ink `#1F1F1F` and error red `#C62828` OK?
  - Which fonts do the mockups use, and what are their licences?
  - Where do Logo_variation and Icon_variation go? Can we have black and white
    wordmark exports?
  - The meal-slot colours.
  - Button label cream or white.
  - A licensed photo for the welcome screen.
- The mockups show things with no feature behind them yet (recipe photos, a recipe
  detail screen, difficulty, ingredient swaps, social login, Explore). They're listed
  under "Not implemented" in `docs/DESIGN_SYSTEM.md`. Recipe photos and difficulty
  would be data model changes.
- Plan Sprints 2 and 3; confirm how the rubric's hours-per-person applies to a
  one-week Sprint 1.
- Stakeholder communication plan for Sprint 1 (missing from the plan template).
- Decide which phones the team tests on (iOS, Android, or both).
- Tradeshow demo build (N-22), all in `docs/DEMO_BUILD.md`:
  - Before the first build: Expo Doctor reports seven Expo packages one patch release
    behind SDK 57 (`expo`, `expo-constants`, `expo-glass-effect`, `expo-linking`,
    `expo-router`, `expo-splash-screen`, `expo-sqlite`). Run `npx expo install --fix`,
    then the checks.
  - The demo build is the first time the app runs against a real Firebase project on a
    phone. Do the Android build and the phone checks early, before the iOS review.
  - Guests enter emails and allergies. The booth sign and the TestFlight description
    must say what is collected and that it's deleted after the show. Apple may ask for
    this as a privacy policy URL.
  - After the show: delete the demo Firebase project, expire the TestFlight build and
    stop sharing the APK link.
  - The EAS `preview` environment holds the demo backend. A real preview build later
    needs its own environment.
- Upgrade to Expo SDK 58. It fixes the `decode-uri-component` advisory in
  expo-router's deep-link parsing (moderate DoS, ships in the app). Everyone on
  the team needs an Expo Go that supports SDK 58. It also adds `usePreventRemove`
  (documented from SDK 58), which the recipe edit screen can use to ask before
  discarding unsaved changes.
- Known `npm audit` advisories with no upstream fix yet, dev tooling only (not in
  the app): `braces` (Metro/Jest), `node-forge` (Expo CLI), the copy of `zod`
  nested inside `@expo/cli`, and `uuid` under `@expo/ngrok`. `@expo/ngrok` is a
  dev dependency so `expo start --tunnel` works on campus Wi-Fi; installing it
  globally doesn't work on Windows, because Expo CLI can't find npm's global folder. The app's own `zod` is ^4.6.7, which has the
  memory-exhaustion fix (GHSA-mrhx-c7xc-m3w5). Re-check with
  `npm audit` each sprint. Never run `npm audit fix --force` (it downgrades Expo
  and Firebase).
- `package.json` `overrides` force `@grpc/grpc-js` ^1.13.6 (Firestore still pins
  ~1.9) and `js-yaml` ^4.1.1 under `@istanbuljs/load-nyc-config`. Remove each
  override once the upstream package updates its own dependency.
