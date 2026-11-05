import { useEffect, useState } from "react";
import { divIcon } from "leaflet";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { yerevan, yerevanZoom } from "@/constants/map";
import { palette } from "@/constants/accesslyn";
import type { AccesslynMapProps } from "@/types/map";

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

function Viewport({ resetVersion }: { resetVersion: number }) {
  const map = useMap();
  useEffect(() => {
    if (resetVersion > 0) map.setView(center, yerevanZoom);
  }, [map, resetVersion]);

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export function AccesslynMap({ markers, selectedId, onSelect, resetVersion }: AccesslynMapProps) {
  const [tileFailure, setTileFailure] = useState(false);
  const [tileAttempt, setTileAttempt] = useState(0);

  return (
    <div style={{ position: "absolute", inset: 0 }} aria-label="Map of Yerevan" role="region">
      <MapContainer
        center={center}
        zoom={yerevanZoom}
        scrollWheelZoom={false}
        style={{ width: "100%", height: "100%", background: palette.mint, isolation: "isolate" }}
      >
        <Viewport resetVersion={resetVersion} />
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
