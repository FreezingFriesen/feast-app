# Feast Maestro flows (CPRG305 Assignment 3)

UI test flows for the A3 test cases. They drive the app in Expo Go on an Android emulator,
against the Firebase development project. Nothing here ships in the app.

## What you need
- Maestro 2.13 (`maestro --version`).
- An Android emulator. The A3 runs used a Pixel 7 profile with the Google APIs Android 36
  x86_64 image and 4 GB of RAM.
- Expo Go 57.0.9 on the emulator (Expo CLI installs it the first time you press `a`).
- Metro on the laptop in production mode, reached through `adb reverse`, so the emulator
  needs no Wi-Fi to load the app:

  ```
  npx expo start --no-dev --minify --port 8081
  adb -s emulator-5554 reverse tcp:8081 tcp:8081
  ```

- `.env.local` with `EXPO_PUBLIC_BACKEND=firebase` and the six Firebase values for the
  development project.
- The on screen keyboard turned off. Gboard autocorrects text typed into the recipe form,
  and its keyboard covers the controls Maestro needs. Before a run:

  ```
  adb -s emulator-5554 shell pm disable-user --user 0 com.google.android.inputmethod.latin
  adb -s emulator-5554 shell pm disable-user --user 0 com.google.android.tts
  ```

  Afterwards, turn them back on with `pm enable` and choose Gboard again with
  `ime set com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME`.

## Secrets
No flow holds an email address or a password. They come in as `-e` values when Maestro
starts, read from a secrets file outside the repo, by a runner script that also removes
them from the saved output. Never type a password into a command you share, and never take
a screenshot of a screen that shows a real email address.

Values a flow can need: `MAIN_EMAIL`, `MAIN_PASSWORD` (the main test account),
`U1_EMAIL`, `U1_PASSWORD`, `U2_EMAIL`, `U2_PASSWORD`, `U3_EMAIL`, `PW7`, `PW129` (TC061)
and `EMAIL`, `PASSWORD`, `USERNAME`, `CONFIRM` (account setup, and TC065). `DONE` is the
number of TC071 edits already saved, for `continuations/tc071_resume.yaml`. The two device
flows take plain test values, not secrets: `FROM`, `TO` (the titles in TC068's edit),
`EXPECT`, `NOT1`, `NOT2`, `STEP` (what TC068's reconnect checks), and `DAY`, `EXPECT`,
`SERVINGS`, `SYNC`, `AIRPLANE_AFTER`, `STEP`, `VARIANT` (TC069). `setup/sign_in_account.yaml`
takes `EMAIL`, `PASSWORD` and `SHOT` (its screenshot name). Every flow also takes
`DEV` (the emulator letter, A or B) and `RUN_DATE` (YYYY-MM-DD), which name the
screenshots.

## Layout
- `config.yaml`: a plain `maestro test .maestro` runs only the top level flows.
- `tcNNN_*.yaml`: one flow per test case, tagged `tcNNN` plus a priority (`high`,
  `medium`, `low`) and `offline` where airplane mode is used.
- `setup/`: the test data each group needs (accounts, recipes, a meal plan, the allergy
  toggle, Sync now). Run these by name, once.
- `subflows/`: shared steps (launch, sign in, create a recipe, open a planner day, add a
  meal, open a grocery week, airplane mode on and off, wait for "Everything is synced.").
- `continuations/`: the rest of a case whose first run saved data and then stopped on a
  test tool error, so the case isn't run again from the start (which would save a second
  copy, or retype edits that are already saved).

## Running one flow
```
maestro --device emulator-5554 test -e DEV=A -e RUN_DATE=2026-12-05 .maestro/tc036_week_slots.yaml
```

For evidence, add `--format JUNIT --output <run>/report.xml --test-output-dir <run>
--debug-output <run>/debug --flatten-debug-output`. Screenshots land in
`<run>/debug/<flow name>/takeScreenshot/`.

After a change to app code, restarting Metro isn't enough. Expo Go, opened with
`exp://127.0.0.1:8081` in production mode (`--no-dev`), can start from the bundle it
stored earlier (`files/.expo-internal/bundle` in its private folder) without asking Metro.
Before a run that should test the change: stop Expo Go, delete that one file (as root on
the emulator), cold start, and check both that Metro logs a new "Bundled" line and that
the new stored bundle contains a string from the change.

## Order and state
The flows build on each other's data, so run the groups in this order.
Log out removes the phone's recipes, meal plans, grocery check marks and added items, so
the groups that share the main account run without logging out.

| Group | Account | Flows, in order |
|---|---|---|
| S1 Accounts | new accounts | `setup/sign_up_account.yaml` per account, `tc061_sign_up_limits`, `tc062_log_in_online` |
| S2 Recipes | main | `tc019`, `tc020`, `tc021`, `tc022`, `tc023`, `tc024`, `tc027`, `tc028`, `tc030` |
| S3 Allergens | main | `setup/s3_recipes`, `setup/toggle_allergy` (Milk), `tc034`, `tc035`, `setup/toggle_allergy` (Milk again, which clears it) |
| S4 Planner | main | `setup/s4_recipes`, `tc036`, `tc037`, `tc038`, `tc040`, `tc045`, `tc041`, `tc039`, `tc042`, `tc046` |
| S5 Grocery | main | `setup/s5_recipes`, `setup/s5_plan`, `tc047`, `tc058`, `tc050`, `tc053`, `tc051`, `tc052`, `tc056` |
| S6 Offline | main | `tc031`, `tc043`, `tc054`, `tc070_kill_prepare` and `tc070_kill_check`, `setup/s6_toggle_recipe`, `tc071`, `tc062_log_in_offline` |
| S7 Display | typical | `setup/sign_out_current` (main), `setup/sign_up_account` (typical), the seed script (runner), `setup/sync_now`, `tc026`, `tc029`, `tc032` |
| S8 Delete | throwaway | `setup/sign_up_account` (throwaway, username a3delete), `setup/s8_delete_recipes`, the verify script with `--uid-file` (runner), `tc065`, the verify script again |
| S9 Two devices | main, on both emulators | `tc075_fresh_install_smoke` on B, `setup/sign_in_account` on A and on B, then TC068 and TC069 in the order under "S9" below, with the verify script before and after each, then TC063 on B |

S1 to S8 run on Feast_A. S9 adds Feast_B and switches between the two with `--device`.

**TC077 regression** (Feast_A, a new `regress` account): `tc075_fresh_install_smoke`
(sign up), `setup/sign_out_current`, `tc062_log_in_online`, then every flow tagged `high`
in the S2 to S7 order above, with their setup flows, plus `tc030` and `tc040`, whose data
later flows use. Differences from the first run:
- `tc061`, `tc063` and the `twodevice` flows (TC068, TC069, TC072) aren't run again.
  `tc061`'s accepted values sign up new accounts (the names are taken now), `tc063` needs
  root and Feast_B's clock moved, and the others need both emulators.
- `tc021` (Medium) isn't run, so there is no Fifty Rows recipe.
  `setup/regress_extra_recipe` makes "Regress Extra" instead, and `tc071` gets the 20
  titles with `-e TITLES=...` (comma separated, in edit order).
- `tc022` runs before `tc024`, so its last check accepts Chicken Stir Fry with 4 or 6
  servings.
- `tc026` runs on the regress account after the seed script adds the fixtures to it
  (`--recipes 1 --fixtures`).

The dates in the S4 and S5 flows are fixed to the A3 run (this week is Mon Nov 30 to Sun
Dec 6, 2026). On another week, change the day labels and week ranges first.

## Test data and expected results worked by hand
The ingredient names are exact names or aliases from the v6 ingredient data, so the app
matches them. `grandma's spice mix` matches nothing on purpose. The app's cup is 250 ml.

### TC019
Title `Chicken Stir Fry`, Servings 4, Dinner. `Chicken breast` 500 g, `Bell pepper`
2 piece, `Soy sauce` 2 tbsp. Two steps. List row: "4 servings · 3 ingredients".

### S3 (TC034, TC035)
Servings 2 and one step `Mix.` each:

| Recipe | Rows | Contains |
|---|---|---|
| Milk Test R1 | `whole milk` 1 cup, `White sugar` 1 tbsp | milk |
| None Test R2 | `White sugar` 1 tbsp, `Salt` 1 pinch | neither |
| Unmatched Test R3 | `White sugar` 1 tbsp, `grandma's spice mix` 1 tsp | unknown (no match) |
| Wheat Test R4 | `All-purpose flour` 1 cup, `Salt` 1 pinch | wheat |
| Both Test R5 | `whole milk` 1 cup, `All-purpose flour` 1 cup | milk and wheat |

With Milk: R1 and R5 hidden (2), R3 shown with "Couldn't check: grandma's spice mix".
With Milk and Wheat: R1, R4, R5 and Scaling Test (All-purpose flour) hidden (4).

### S4 (TC036 to TC046)
One step `Cook.` each:
- `Oatmeal`, Servings 1, Breakfast: `Oats` 0.5 cup
- `Pancakes`, Servings 4, Breakfast: `All-purpose flour` 1 cup, `Whole raw egg` 1 piece
- `Soup` (renamed `Tomato Soup` in TC041), Servings 4, Lunch and Dinner: `Tomato sauce`
  2 cup, `Vegetable broth` 2 cup, `Salt` 1 pinch

TC045: Soup at Tuesday lunch (4 servings) and dinner (set to 2, so half). Grocery list:
Tomato sauce 2 + 1 = 3 cups, Vegetable broth 2 + 1 = 3 cups, Salt 1 + 0.5 = 1.5 pinches.
TC041: Tomato sauce becomes 3 cups in the recipe, so 3 + 3 x 2 / 4 = 4.5 cups.

### S5 (TC047 to TC059)
All Servings 4, one step `Cook.`:

| Recipe | Meal | Rows |
|---|---|---|
| Grocery Pancakes | Breakfast | `All-purpose flour` 2 cup, `whole milk` 1 cup, `Whole raw egg` 2 piece, `White sugar` 2 tbsp, `Salt` 1 pinch, `Baking powder` 2 tsp |
| Grocery Chicken Wraps | Lunch | `All-purpose flour` 250 g, `Salt` 2 pinch, `Canola oil` 3 tbsp, `Chicken breast` 500 g |
| Grocery Creamy Penne | Dinner | `Penne rigate noodles` 400 g, `whole milk` 1 cup, `Grated parmesan` 0.5 cup, `Garlic` 2 piece, `Unsalted butter` 2 tbsp |
| Grocery Veggie Soup | Lunch | `Carrot` 3 piece, `Vegetable broth` 4 cup, `grandma's spice mix` 1 tbsp, `Garlic` 1 piece |
| Grocery Salmon Bowl | Dinner | `Salmon` 400 g, `Long grain white rice` 1.5 cup, `Soy sauce` 2 tbsp |
| Grocery Spinach Salad | Lunch | `Spinach` 1 cup, `Spinach` 100 g, `Olive oil` 1 tbsp |

Plan. Week A (Dec 7 to 13): Mon Dec 7 Grocery Pancakes, Grocery Chicken Wraps, Grocery
Creamy Penne. Tue Dec 8 lunch Grocery Veggie Soup, dinner Grocery Salmon Bowl. Week B
(Dec 14 to 20): Mon Dec 14 lunch Grocery Spinach Salad. Week C (Dec 21 to 27): nothing.
A picked meal takes the recipe's servings (4), so nothing is scaled.

Week A, 5 recipes, 22 rows, 18 lines, sorted by name ignoring capitals:

| Line | Amount | Working |
|---|---|---|
| All-purpose flour | 514 g | 2 cups = 500 ml = 500 / 250 x 132 g (v6 `gramsPerCup` 132) = 264 g, plus 250 g |
| Baking powder | 2 tsp | |
| Canola oil | 3 tbsp | |
| Carrot | 3 pieces | |
| Chicken breast | 500 g | |
| Garlic | 3 pieces | 2 + 1 |
| grandma's spice mix | 1 tbsp | no match, listed with its typed name |
| Grated parmesan | 0.5 cup | |
| Long grain white rice | 1.5 cups | |
| Penne rigate noodles | 400 g | |
| Salmon | 400 g | |
| Salt | 3 pinches | 1 + 2 |
| Soy sauce | 2 tbsp | |
| Unsalted butter | 2 tbsp | |
| Vegetable broth | 4 cups | |
| White sugar | 2 tbsp | |
| whole milk | 2 cups | 1 + 1, one line |
| Whole raw egg | 2 pieces | |

Each line is a checkbox whose label is "name, amount in words", for example
"All-purpose flour, 514 grams" and "Grated parmesan, 0.5 cups". The flows match those
labels.

- TC051: Grocery Chicken Wraps to 8 servings (8 / 4 = 2, so its rows double).
  All-purpose flour 264 + 500 = 764 g, Salt 1 + 4 = 5 pinches, Canola oil 6 tbsp, Chicken
  breast 1000 g.
- TC050, week B: v6 Spinach has no `gramsPerCup`, so Spinach stays on two lines, 1 cup and
  100 g, each with the caption "Also listed in another unit", and no combined total.
  Olive oil 1 tbsp.
- TC053, week C: "No meals planned this week" and "Open the meal planner".
- TC052 and TC056: ticks and added items are stored on the phone only, per week.

### S6 (offline)
- TC031, scaling with airplane mode on: Chicken Stir Fry (6 servings) at 7 is 583.33 g,
  2.33 pieces, 2.33 tbsp. Scaling Test (4) at 5 is 2.5 cups, 3.75 pieces, 0.63 tsp.
  Grocery Pancakes (4) at 5 is 2.5 cups, 1.25 cups, 2.5 pieces.
- TC070: `tc070_kill_prepare` fills the form offline and stops before Save. The runner
  reads Save's position from the screen and runs `input tap X Y && am force-stop
  host.exp.exponent` in one `adb shell` call. `tc070_kill_check` then accepts either the
  whole recipe or none of it.
- TC071: 20 recipes get the notes "Offline edit 01" to "Offline edit 20" offline. The
  verify script then counts them on the server (`--notes-prefix "Offline edit "`). If
  TC070 didn't save Kill Test, the account has 19 recipes, so `setup/s6_toggle_recipe`
  adds a 20th (Toggle Test) online and syncs it first.

### S7 (seeded fixtures, typical account)
The seed script writes 50 numbered recipes, one week of meals and three fixtures
(`src/testing/seed/buildSeedDocuments.ts`):
`npm run seed:test-data -- --email <typical> --recipes 50 --weeks 1 --fixtures --catalog
<v6 csv> --expect-project <project>`, a dry run first, then `--write`.
- TC026, Test Lasagna (A3 fixture): subtitle "Lunch, Dinner / 1 h 30 min" (prep 30 plus
  cook 60), stats "Total time: 1 h 30 min", "Ingredients: 10", "Servings: 6", and the 10
  rows in order, each read as "name, amount in words, note", e.g. "Mozzarella, 300 grams,
  shredded" and "Grated parmesan, 0.5 cups".
- TC029, Max Recipe (A3 fixture): 1 serving, row 01 is 100000 g, row n (02 to 50) is n of
  the unit g, ml, cup, tbsp, tsp, piece, pinch, kg, l, oz, lb in turn (unit number
  (n minus 1) mod 11). At 100 servings every amount is 100 times bigger: row 01 shows
  "10000000 g", row 03 "300 cups", row 11 "1100 lb", row 50 "5000 pieces".
- TC032, Grandma’s Jalapeño Mac & Cheese (curly apostrophe): subtitle "Dinner / 30 min".
  Step 2 is exactly 1,000 characters and ends " This is the end of the 1,000 character
  step." The flow copies the step's text from the screen and checks its length is 1000.

### S8 (account deletion)
- TC065: the throwaway account gets two synced recipes, Delete Test One and Delete Test
  Two. The verify script with `--uid-file <file outside the repo> --username a3delete`
  remembers the account's user ID before the deletion, so the read after it can still
  check the account's documents: account not found, profile absent, 0 recipes, 0 meal plan
  entries, username free.

### S9 (two devices, main account)
Both emulators are signed in to main and show "Everything is synced." before each case.
- TC068, last edit wins:
  1. `tc068_offline_title_edit` on A (FROM Toggle Test, TO Conflict Title A), offline.
  2. The same on B at least 60 seconds later (TO Conflict Title B).
  3. `tc068_reconnect` on A (EXPECT Conflict Title A), then on B (EXPECT Conflict Title B),
     then on A again (EXPECT Conflict Title B). NOT1 and NOT2 are the titles that must not
     appear anywhere in the list.
  4. The verify script with `--recipe-title`: one document, titled Conflict Title B, with
     the ID Toggle Test had.
- TC069 (revised), deletes stay deleted. The app has no recipe delete screen, so a
  planned meal removal (also a soft delete) stands in for the deleted recipe. Tomato Soup
  goes in the Dinner slot of Sat, Dec 5 (variant 1) or Sun, Dec 6 (variant 2), both empty
  before.
  1. `tc069_plan_meal` on A.
  2. `tc069_check_meal` on B (EXPECT present, SYNC yes, AIRPLANE_AFTER on).
  3. `tc069_remove_meal` on A.
  4. Variant 1: `tc069_check_meal` on B offline (EXPECT present, SYNC no: the stale copy),
     then online (EXPECT absent, SYNC yes).
  5. Variant 2: `tc069_offline_servings` on B (4 to 5 servings, offline, after the
     removal), `tc069_pending_check` on B ("1 change will sync when you're back online."),
     then `tc069_check_meal` on B (EXPECT absent, SYNC yes).
  6. `tc069_check_meal` on A (EXPECT absent, SYNC yes).
  7. The verify script with `--entry <date>:dinner`: no live entry, and the Tomato Soup
     entry is deleted with A's removal time and 4 servings.
- TC063, the 30 day session, on B. The runner moves the clock with adb (root,
  `auto_time 0`, airplane mode on while it moves, Expo Go stopped, `date -s`), and
  `tc063_session_check` only does a cold start and reads the result: it makes no edits,
  never presses Sync now and never signs in.
  1. `setup/sync_now` first: "Everything is synced." with nothing waiting.
  2. Day 0, 29 and 31 after the last sign in: EXPECT `signed_in` with UNTIL (the "Signed in
     until" date on Account Details, sign in date plus 30 days), then `signed_out` (the
     welcome screen with "It's been 30 days since you logged in, so you were signed out.
     Please log in again.").
  3. The clock back to the host's time, `auto_time 1`, then `setup/sign_in_account`.
  Send adb commands that hold spaces from Git Bash: Windows PowerShell 5.1 drops the inner
  quotes, and toybox `date` then reads a time as a clock to set.
- TC072, restore on a new device, interrupted, on B with the peak account (1,003 recipes,
  1,092 meal plan entries): `tc072_restore_interrupted` (clears Expo Go, logs in, airplane
  mode on and off once the restore passes halfway), then `tc072_checks` (A to Z: first
  Creamy Casserole 0088, last Test Lasagna (A3 fixture)). The runner compares the phone's
  counts with the verify script's.
- TC070 step 3, full storage, on B with main (TITLE is the new recipe's title):
  1. `tc070_storage_prepare` (airplane mode on), then `tc070_storage_form` (fills the form,
     stops before Save).
  2. The runner fills the disk with files in `/data/local/tmp` and presses Save with one
     `adb shell input tap`, sent only while Expo Go has focus (Maestro can't start on a
     full disk, and a system "keeps stopping" dialog would take the tap).
  3. EXPECT "Couldn't save this recipe. Check that your phone has free space, then try
     again." by the button, and the form kept.
  4. The runner deletes the files, then `tc070_storage_retry` (Save again saves) and
     `tc070_storage_check` (cold start, whole list, back online, synced). The verify
     script then shows one new recipe, created at the second press.

## Writing flows
- Text selectors are regular expressions that must match the whole text, ignoring case.
  Escape `. ? + ( )` and type `·` and `–` exactly as the app writes them.
- Lists, the planner and the grocery list keep their scroll position between tabs. Scroll
  up to a known heading before asserting anything near the top.
- New recipes, and recipes just edited, sort first in the recipe list (Newest).
- After typing, `subflows/keyboard_off.yaml` closes a keyboard only if one is showing.
- Every expected result has an `assertVisible` or `assertNotVisible` and a screenshot
  named after the case.
