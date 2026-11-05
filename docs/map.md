# Day 6 map

The protected Map tab starts in Yerevan, Armenia at 40.1792, 44.4991. It shares
marker selection and reset controls across platforms. Web uses React Leaflet
and OpenStreetMap raster tiles with visible attribution. Android uses the
Expo SDK's compatible React Native Maps version and its Google Maps provider.
Opening the map does not ask for the device's location.

The browser implementation loads Leaflet styles only on web. Expo exports
the app as a client-rendered SPA. The map supports dragging and zooming,
and reports tile failures separately from marker-service errors. The web
tile service is suitable for interactive development use under its published
policy. Confirm tile capacity and terms for the hosted app. See the
[OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

The app loads markers through the existing authenticated FastAPI client. The
API verifies the Supabase bearer token and returns three synthetic records.
The app validates the response, including marker labels, IDs, categories,
and coordinate ranges. Day 7 will connect the map to real Supabase/PostGIS
facilities. These demonstration locations are unsuitable for planning care.

## Owner testing

1. Start FastAPI and Expo using the [local setup guide](deployment.md).
2. Sign in and open **Map**. Check that street tiles load in Yerevan and that
   three demo pins appear.
3. Drag and zoom. Select a pin or a demo location from the list and verify that
   its details show **Demonstration only**. Choose **Reset to Yerevan**.
4. Reload the page while signed in. The map should reopen and load its pins.
5. For Android, use the computer's LAN address for the API and the matching
   Expo Go version. Repeat pan, pinch zoom, selection, and reset on the phone.

Automated checks cover protected marker access, the response contract, client
validation, marker selection, and the empty and retry states. The signed-in web
preview loaded tiles and all three markers, displayed pin details, and restored
the map after refresh. Android bundling is separate from Android device testing.
