# End of the Month (آخر الشهر) — iPhone and iPad app

SwiftUI app for iOS 17 and later. Project: `App/EndOfMonth.xcodeproj`, scheme `EndOfMonth`.
Packages next to it: `GameCore` (rules), `GameStage` (3D), `GameNet` (rooms and live lines). No third-party code.

## Run it on your own iPhone with a free Apple ID

1. Open `ios/App/EndOfMonth.xcodeproj` in Xcode.
2. Xcode > Settings > Accounts: add your Apple ID. A "Personal Team" appears.
3. Select the project, then the **EndOfMonth** target, then **Signing & Capabilities**. Leave
   "Automatically manage signing" on and pick your Personal Team. (The project ships with no team set.)
4. If Xcode says the bundle identifier is not available, change `APP_BUNDLE_ID` in one place:
   project (not target) > **Build Settings** > search `APP_BUNDLE_ID`, for example `com.yourname.akhershahr`.
5. Connect the iPhone by cable, tap **Trust** on it, and choose it as the run destination.
6. On the iPhone: Settings > Privacy & Security > **Developer Mode** > on, then restart it.
7. Press Run. The first time, on the iPhone: Settings > General > VPN & Device Management > your Apple ID > **Trust**.

With a free account the app stops opening after 7 days (run it again from Xcode), and TestFlight and the App Store
are not available. Both need the paid Apple Developer Program. The app uses no capability that a free account lacks.

## Server

Solo play needs no network. Rooms and live family lines use one address, `AppConfig.serverURL`
(`App/EndOfMonth/App/AppConfig.swift`). To use a server on your Mac from the simulator, add the launch argument
`-serverURL http://127.0.0.1:8787`.

## Tests

In Xcode: Product > Test. The room tests are skipped unless the local test server is running:

    node ios/App/Tools/test-server.mjs

It serves the game's rooms on `127.0.0.1:8799` (with a switch on `:8798` to cut the connection,
and a second game on `:8797` that stops waiting for away players after a second) and answers live
lines itself, so no AI key is needed and the public site is never contacted.

## Links

`akhershahr://seed/42` and `akhershahr://room/KQRT` work now. A link that would replace a month in progress asks first.

The app also handles `https://a5er-elshahr.up.railway.app/?seed=N` and `?room=CODE`, but iOS only sends those to
the app after two more steps, which need a **paid** account:

1. Target > Signing & Capabilities > add **Associated Domains** with `applinks:a5er-elshahr.up.railway.app`
   (entitlement `com.apple.developer.associated-domains`).
2. The site must serve this at `https://a5er-elshahr.up.railway.app/.well-known/apple-app-site-association`,
   with `Content-Type: application/json` and no redirect (replace `TEAMID` and the bundle id):

```json
{
  "applinks": {
    "details": [
      {
        "appIDs": ["TEAMID.com.mvvhmxd.akhershahr"],
        "components": [
          { "/": "/", "?": { "room": "????" } },
          { "/": "/", "?": { "seed": "?*" } }
        ]
      }
    ]
  }
}
```

`server/index.mjs` serves files from `dist/`, so the file also needs a JSON content type there (it has no extension).
