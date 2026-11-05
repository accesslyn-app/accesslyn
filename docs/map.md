# Accesslyn facility map

The protected Map tab starts in Yerevan, Armenia at 40.1792, 44.4991. Web uses
React Leaflet and OpenStreetMap raster tiles. Android uses Expo-compatible
React Native Maps and its Google Maps provider. Both platforms show facility
locations from the same authenticated [FastAPI endpoint](facilities-api.md).

When the map stops moving, the app waits briefly and requests the visible
bounds. A newer query cancels the previous request, and stale responses cannot
replace newer results. The 5 km search uses the map center and works without
requesting device location. Reset returns to Yerevan. The map shows loading,
empty, zoom-in, and retry states.

Pins open the facility detail page, which shows the name, category, and approximate address. Accessibility
information is unavailable for the [starter locations](data-sources.md).
Facility locations derived from OpenStreetMap retain attribution. Confirm tile
capacity and terms for the hosted app. See the
[OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Owner testing

1. Start FastAPI and Expo using the [local setup guide](deployment.md).
2. Sign in and open **Map**. Check that Yerevan has real facility pins.
3. Select a pin and check its address and unknown accessibility state. Go back,
   open Facilities, and verify that the directory opens the same detail page.
4. Pan to another area, zoom, and try the 5 km search. Reset to Yerevan.
5. Refresh while signed in, then repeat on Android when ready.
