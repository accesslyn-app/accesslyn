# Local web and Android setup

1. Start FastAPI using the [backend instructions](../backend/README.md).
2. Add `EXPO_PUBLIC_API_URL` to your ignored `mobile/.env`. Retain the two
   existing Supabase settings.
3. From `mobile`, start the preview with `npx expo start --web --port 8082`.
   Restart Expo after changing the API URL.

| Expo client | API URL |
| --- | --- |
| Desktop browser | `http://localhost:8000` |
| Standard Android emulator | `http://10.0.2.2:8000` |
| Physical Android phone | `http://<computer-lan-ip>:8000` |

For a physical device, use a trusted private network, connect both devices to it,
and run Uvicorn with `--host 0.0.0.0`. Local Android HTTP support depends on the
build's network settings. Use HTTPS for production and avoid transmitting test
access tokens over shared networks. CORS origins must match the browser origin
exactly, including the port. Set `API_DOCS_ENABLED=false` for production.

## Owner acceptance

- Open `http://localhost:8000/health`. Expect `status: ok`.
- Open `http://localhost:8082`, sign in, and select **Profile**. Verify that
  your name and role load from FastAPI and your email matches your session.
- Stop FastAPI, reopen Profile, and check the error. Restart the server and
  tap **Retry profile**.
- With an authorized test administrator, open **Admin Overview** and check the
  API confirmation. Restore the test profile's original role after testing.
- Repeat Profile on Android with its API URL. Earlier Android navigation and
  native email callback checks are tracked in the Day 3 and Day 4 guides.


## Android map provider

React Native Maps is included in the matching Expo Go version. For your own
Android binary, choose the Android package ID, enable Maps SDK for Android,
and restrict the Maps key to the package ID and signing certificate SHA-1.
Set `GOOGLE_MAPS_API_KEY` in the build environment. The Expo config reads it
for the React Native Maps plugin. Rebuild the binary after setting the key.

See [Expo's React Native Maps setup](https://docs.expo.dev/versions/v58.0.0/sdk/map-view/).

## Day 30 web delivery

The project must have a shareable HTTPS web URL linked from the GitHub
repository. The GitHub release flow should build the Expo web app from the
merged repository and publish it to a host with SPA routing, including direct
access to `/map` and the authentication callback. Run FastAPI on a Python-capable
host over HTTPS, set the production API URL at web build time, and configure
backend CORS and Supabase email redirects for the web domain. The final handoff
should include the deployed URL and an acceptance check from a separate device.
