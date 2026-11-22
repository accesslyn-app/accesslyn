import { useEffect, useRef, useState } from "react";
import { divIcon } from "leaflet";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { yerevan, yerevanZoom } from "@/constants/map";
import { palette } from "@/constants/accesslyn";
import type { AccesslynMapProps, Bounds } from "@/types/map";

const center: [number, number] = [yerevan.latitude, yerevan.longitude];

function pin(color: string) {
  return divIcon({
    className: "",
    html: `<span style="display:block;width:100%;height:100%;box-sizing:border-box;border:3px solid white;border-radius:50%;background:${color};box-shadow:0 1px 4px #0008"></span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

const defaultPin = pin(palette.ink);
const selectedPin = pin(palette.teal);

function Viewport({ resetVersion, onViewport }: { resetVersion: number; onViewport: (bounds: Bounds) => void }) {
  const map = useMap();
  const previousReset = useRef(resetVersion);
  useEffect(() => {
    if (resetVersion !== previousReset.current) map.setView(center, yerevanZoom);
    previousReset.current = resetVersion;
  }, [map, resetVersion]);

  useEffect(() => {
    const reportBounds = () => {
      const bounds = map.getBounds();
      const centerLon = map.getCenter().lng;
      const shift = 360 * Math.floor((centerLon + 180) / 360);
      onViewport({
        min_lat: Math.max(-90, bounds.getSouth()),
        min_lon: bounds.getWest() - shift,
        max_lat: Math.min(90, bounds.getNorth()),
        max_lon: bounds.getEast() - shift,
      });
    };
    reportBounds();
    map.on("moveend", reportBounds);
    return () => { map.off("moveend", reportBounds); };
  }, [map, onViewport]);

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export function AccesslynMap({ markers, selectedId, onSelect, onViewport, resetVersion, initialViewport, expanded = false }: AccesslynMapProps) {
  const [tileFailure, setTileFailure] = useState(false);
  const [tileAttempt, setTileAttempt] = useState(0);

  return (
    <div className="accesslyn-map" style={{ position: "absolute", inset: 0 }} aria-label="Map of Yerevan" role="region">
      <style>{`.accesslyn-map .leaflet-control-zoom a { width: 44px; height: 44px; line-height: 44px; font-size: 24px; } .accesslyn-map .leaflet-control-zoom a:focus-visible { outline: 3px solid #5942E9; outline-offset: 2px; }`}</style>
      <MapContainer
        center={center}
        zoom={yerevanZoom}
        bounds={initialViewport ? [[initialViewport.min_lat, initialViewport.min_lon], [initialViewport.max_lat, initialViewport.max_lon]] : undefined}
        scrollWheelZoom={expanded}
        style={{ width: "100%", height: "100%", background: palette.mint, isolation: "isolate" }}
      >
        <Viewport resetVersion={resetVersion} onViewport={onViewport} />
        <TileLayer
          key={tileAttempt}
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
          maxZoom={19}
          eventHandlers={{ tileerror: () => setTileFailure(true) }}
        />
        {markers.map((marker) => (
          <Marker
            key={marker.id}
            position={[marker.latitude, marker.longitude]}
            icon={marker.id === selectedId ? selectedPin : defaultPin}
            alt={marker.name}
            title={marker.name}
            eventHandlers={{ click: () => onSelect(marker.id) }}
          />
        ))}
      </MapContainer>
      {tileFailure && (
        <div role="status" style={{
          position: "absolute", bottom: 26, left: 12, right: 12, padding: 10,
          color: palette.ink, background: palette.paper, borderRadius: 8,
        }}>
          Some map tiles could not load.{" "}
          <button type="button" onClick={() => {
            setTileFailure(false);
            setTileAttempt((attempt) => attempt + 1);
          }}>Retry tiles</button>
        </div>
      )}
    </div>
  );
}
