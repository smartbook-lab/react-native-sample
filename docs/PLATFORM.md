# React Native / Expo setup

Start with [clone-to-run setup](SETUP.md) for installation, app registration and .env values.

A system-browser flow with device PKCE and Expo SecureStore, plus the npm SDK backend.

```sh
# Configure an HTTPS PUBLIC_ORIGIN for the backend and register its /callback.
npm start
# Another terminal, after setting EXPO_PUBLIC_BACKEND_URL to that HTTPS origin:
npm run mobile
# Use an Expo development build for the custom callback scheme.
```

App.js uses expo-web-browser.openAuthSessionAsync, not an embedded WebView. expo-crypto generates a 32-byte device verifier; its S256 challenge starts the backend handoff. Only a matching verifier can redeem the one-use handoff. Expo SecureStore protects pending-flow and session data; app secrets never enter the Expo environment.

Set MOBILE_RETURN_URI=smartbook-react-native-sample://auth/complete on the backend. The scheme in app.json and App.js must match. Use an installed development build: Expo Go does not provide this sample's owned custom scheme. A physical device requires an HTTPS backend reachable by that device; the phone's localhost is not your computer. Before a store release, configure Universal Links/App Links and test app resume/cold start/cancellation on both platforms. Run npx expo install --check and align dependencies with the chosen Expo SDK before native builds.
