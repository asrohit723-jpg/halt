# Installing Halt on iPhone and iPad, and updating it without reinstalling

## Expo Go (needs an Expo account on the Mac and the phone)

iPhone can't install an app from a downloaded file the way Android installs an APK. **Expo Go**, Expo's app from the App Store, runs Halt straight from this Mac. It only opens projects when both the Mac (`npx expo login`) and Expo Go are signed in to the same free Expo account. We use the Xcode install (section A) instead.

1. On the iPhone, install **Expo Go** from the App Store (once).
2. On the Mac, start the app server with a tunnel, so the phone works on any network, even mobile data:
   ```bash
   npm run go
   ```
   The first time only, install the tunnel helper: `npm install -g @expo/ngrok@^4.1.0`. The command uses Node 22 or newer (`nvm use 22`).
3. Scan the QR code it prints with the iPhone **Camera** app and tap the banner. Halt opens inside Expo Go. Next time, Halt is listed under **Recently opened** in Expo Go, as long as the server is running.

**Updates are instant:** save a file on the Mac and the phone reloads by itself in a second or two. To reload by hand, shake the phone and tap **Reload**.

**Limits:**
- The Mac must be on with `npm run go` running.
- The QR address changes each time the server restarts; scan the new one.
- Push notifications are limited in Expo Go.
- The "Check for updates" row says *development*, because Expo Go always loads the newest code anyway.

---

## Installing it as a real app

There are two ways to put Halt on an iPhone, and one way to update it afterwards:

| | **A. Your own iPhone, free Apple ID** | **B. Any iPhone or iPad, TestFlight** |
|---|---|---|
| Cost | Free | Apple Developer Program, $99 a year |
| Who can install | Your own devices (up to 3), plugged into this Mac | Anyone you invite by email or public link (up to 10,000) |
| How long it lasts | 7 days, then reinstall from the Mac | 90 days per build |
| Ready | Tonight | After Apple approves your membership (often 1–2 days) |
| Over-the-air updates | Yes | Yes |

Updates (section C) work the same for both: change the code, run one command, and every installed app picks up the change the next time it opens. No reinstall, as long as the change is JavaScript, images or text.

---

## Optional: over-the-air updates (needs a free Expo account)

Updates are served by **Expo Update**, which is free for a small group of testers.

1. Create a free account at <https://expo.dev/signup>.
2. In Terminal, from the project folder:
   ```bash
   npx eas-cli@latest login
   ```
   ```bash
   npx eas-cli@latest update:configure
   ```
   This creates the Halt project on expo.dev and adds its update address (`updates.url`) and `extra.eas.projectId` to `app.json`. Commit that change.
3. Copy the app's public settings to Expo, so updates can reach Supabase and Stripe:
   ```bash
   npm run update:env
   ```
   It sends only the `EXPO_PUBLIC_*` values from `.env`. They are compiled into the app anyway, so they are public. Server secrets (service role key, Stripe secret key, AI keys) never leave the Mac. Run it again whenever you change an `EXPO_PUBLIC_*` value.

The app is already set up for this: `expo-updates` is installed, `runtimeVersion` follows the app version, and installed builds listen on the `production` channel (see `app.json`).

---

## A. Your own iPhone, free Apple ID (what we use now)

You need this Mac with Xcode, the iPhone and a USB cable. No Expo account and no paid Apple account.

**First time only:**
1. Plug the iPhone in, unlock it and tap **Trust**.
2. In Xcode, open **Window → Devices and Simulators** and click the iPhone. This makes the **Developer Mode** switch appear on the phone.
3. On the iPhone, go to **Settings → Privacy & Security → Developer Mode** (near the bottom). Turn it on, restart, then tap **Turn On**.
4. In Xcode, open **Settings → Apple Accounts** and add your Apple ID. You get a free "Personal Team".

**Install (and re-install every 7 days):**
```bash
npm run ios:device
```
`scripts/ios-device.sh` does four things:
- regenerates `ios/` for free signing;
- builds a Release copy, which runs without the Mac;
- signs it with your Personal Team;
- installs it on the plugged-in iPhone.

The first build takes 5–10 minutes; later ones are faster.

**First launch only:** on the iPhone, open **Settings → General → VPN & Device Management**, tap your Apple ID, then **Trust**. Then open Halt.

**About free signing:**
- The install expires after 7 days. Run `npm run ios:device` again; your account and data live in Supabase, so nothing is lost.
- At most 3 of your own devices.
- **No remote push notifications.** Free teams can't use that capability, so the script builds without it (`HALT_FREE_SIGNING=1`, see `plugins/withFreeSigning.js`). Everything else works, including the camera, location, maps and payments.
- The iOS app ID is `com.haltconcierge.app`, because `com.halt.app` belongs to another developer.
- **Updates:** a code change means running `npm run ios:device` again with the phone plugged in. The over-the-air updates in section C need an Expo account; they're optional.

---

## B. Any iPhone or iPad: TestFlight (needs the Apple Developer Program)

1. Enroll at <https://developer.apple.com/programs/enroll/>. Approval can take a day or two.
2. Build in Expo's cloud. Expo creates and stores the certificates for you; no Xcode steps are needed:
   ```bash
   npx eas-cli@latest build --platform ios --profile production
   ```
3. Send the build to App Store Connect:
   ```bash
   npx eas-cli@latest submit --platform ios --latest
   ```
4. In [App Store Connect](https://appstoreconnect.apple.com), open **Halt → TestFlight**:
   - **Internal testers** (up to 100 people on your App Store Connect team) can install right away.
   - **External testers**: create a group, add emails or turn on a **public link**. The first build gets a short Beta App Review.
5. Testers install the free **TestFlight** app from the App Store, open your invite or link, and tap **Install**. Works on iPhone and iPad.

TestFlight builds use the `production` channel (set in `eas.json`), so the same `npm run update` reaches them too. Each build lasts 90 days; make a new one before then.

**Ad hoc builds** (`eas build --profile preview`) are the other paid option. They install from a link without TestFlight, but you have to register each device first (`npx eas-cli@latest device:create`), up to 100 per year.

---

## C. Sending an update to every installed app

1. Change the code and check it in the simulator or Expo Go as usual.
2. Publish:
   ```bash
   npm run update -- "Fix the pickup screen"
   ```
3. On the phone, the update arrives in two ways:
   - **Automatically.** The app checks every time it opens and whenever it comes back to the foreground (at most once a minute). When the new version has downloaded, a dark bar says **"A new version of Halt is ready"** with a **Restart** button. If you ignore it, the new version loads the next time the app starts.
   - **By hand.** In **Profile → App version → Check for updates**. If there is a new version, the app downloads it and restarts at once. The line under the button shows which version is running ("1.0.0 · built-in" or "1.0.0 · updated 4 Dec, 18:20").

### What an update can and cannot change

| Goes out as an update (`npm run update`) | Needs a new build and reinstall |
|---|---|
| Screens, text, translations, styles | A new package with native code (`npx expo install` of a camera, maps, payments… module) |
| Logic in `src/`, shared pricing rules | Changes to `app.json`: permissions, plugins, icon, splash, app name, bundle id |
| Images and fonts in the project | An Expo SDK upgrade |

For anything in the right-hand column:
1. Raise `"version"` in `app.json` (for example `1.0.0` → `1.0.1`).
2. Rebuild and reinstall (section A step 3, or a new TestFlight build).
3. From then on, updates go to the new version.

Older installs keep their own version and never receive JavaScript that needs native code they don't have.

Supabase changes (database migrations, Edge Functions) are not app updates. They go live with `npx supabase db push` and `npx supabase functions deploy` and affect every installed app at once.

### If an update doesn't arrive

- Open **Profile → Check for updates** and read the message.
- "Updates work in the installed app, not while developing": you're on a development build (Metro). Updates only apply to Release and TestFlight builds.
- Is the installed build's `version` the same as in `app.json` when you published? A different version means a different runtime, so the update is skipped. Rebuild.
- See what's published: `npx eas-cli@latest update:list --branch production`.
- Undo a bad update: `npx eas-cli@latest update:rollback` (or publish a fixed one).
