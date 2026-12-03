# Decisions

Choices made where the PRD left room, in build order. Each one keeps the demo script (PRD §14) working.

## Platform and libraries

- **Expo SDK 58** (`create-expo-app@latest`, React Native 0.88, React 19.3, expo-router 58). Source under `src/`, routes in `src/app`.
- **Expo Go check** for every dependency (no custom native modules, no Stripe RN SDK):
  | Package | In Expo Go? |
  | --- | --- |
  | expo-camera, expo-location, expo-image-manipulator, expo-secure-store, expo-localization, expo-notifications (local only), expo-web-browser, expo-crypto, expo-clipboard, expo-linking | Yes (Expo SDK modules) |
  | react-native-maps | Yes (Apple Maps on iOS) |
  | react-native-svg, react-native-webview, @react-native-community/datetimepicker, @react-native-async-storage/async-storage | Yes (bundled in Expo Go) |
  | react-native-qrcode-svg, @supabase/supabase-js, @tanstack/react-query, zustand, zod, i18next | Pure JS |
  | leaflet, react-leaflet | Web only (loaded in `.web.tsx` files) |
- **JavaScript tabs** (`expo-router` `Tabs`) rather than native tabs, so the same tab bar works on iOS, Android and web.
- **Supabase key naming:** new projects issue `sb_publishable_…` keys. The app reads `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and falls back to `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- **Money in minor units.** Every amount in the database and in code is an integer in paise/pence. Stripe also takes minor units, so no conversion at the boundary.
- **Shared logic.** Pricing, collect-by, hours, slots, QR signing, codes, state machine and ranking live in `supabase/functions/_shared/logic/*.ts` with no runtime-specific imports. Edge Functions (Deno), the app (Metro) and the tests (Vitest) import the same files.

## Database

- **Host privacy.** Hosts may read booking rows for their spots (needed for Realtime), so personal data on `bookings` is limited to `traveller_first_name` and `collector_name`. The parsed plan lives in `booking_private`, readable by the traveller only.
- **State machine** is enforced by a trigger on `bookings.status` (any role, any path). The one exception is `move_booking_to()`, which revives a `rejected` booking as `reserved` at a new spot because a move reuses the same hold; it sets a transaction-local flag the trigger checks.
- **Opening hours** are implemented twice with the same rules: TypeScript (`hours.ts`) for ranking, and SQL (`spot_open_throughout`) inside the atomic reservation. Both have midnight-spill tests.
- **Slot counting** treats checked-in bags as holding their slot until released, regardless of collect-by (bags physically there).
- **"In use outside Halt"** resets daily: `held_outside_date` must equal the local date for the stepper value to count.
- **Seed users** are created with the Supabase Admin API (`scripts/seed.mjs`), not raw SQL into `auth.users`. Seeded reviews each have a past released booking so the Featured rule is computed honestly.
- **Tag codes** are generated from a fixed PRNG seed (`scripts/tags.mjs`), so `scripts/print-tags.html` always matches the seeded `tags` table.
- **DB tests** run the real migrations in PGlite (WASM Postgres) with a stand-in `auth` schema, because Docker is not available on the build machine.
