// Full-screen map for Explore on the web: Leaflet + OpenStreetMap with rating pins, a selected pin,
// zoom and "show me". Same props and handle as the native ExploreMapView (react-native-maps has no web build).
// @ts-expect-error CSS side-effect import (handled by Metro on web)
import 'leaflet/dist/leaflet.css';
import { useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';

export interface Pin {
  id: string;
  lat: number;
  lng: number;
  label: string;
}

export interface ExploreMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  goTo: (lat: number, lng: number, close?: boolean) => void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function pinHtml(label: string, selected: boolean) {
  const bg = selected ? '#222' : '#fff';
  const fg = selected ? '#fff' : '#222';
  const pad = selected ? '7px 12px' : '5px 9px';
  return `<div style="transform:translate(-50%,-50%);display:inline-block;white-space:nowrap;border-radius:999px;padding:${pad};font:800 ${selected ? 14 : 13}px -apple-system,system-ui,sans-serif;background:${bg};color:${fg};box-shadow:0 2px 6px rgba(0,0,0,.25);cursor:pointer">${esc(label)}</div>`;
}

const ME = '<div style="transform:translate(-50%,-50%);width:16px;height:16px;border-radius:8px;background:#1F5FBF;border:3px solid #fff;box-shadow:0 0 0 6px rgba(31,95,191,.25)"></div>';

/** Hands the Leaflet map instance out of the container. */
function Grab({ onMap }: { onMap: (m: L.Map) => void }) {
  const m = useMap();
  useEffect(() => onMap(m), [m, onMap]);
  return null;
}

export default function ExploreMapView({
  pins,
  selectedId,
  onSelect,
  me,
  ref,
}: {
  pins: Pin[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  me: { lat: number; lng: number } | null;
  ref?: Ref<ExploreMapHandle>;
}) {
  const [map, setMap] = useState<L.Map | null>(null);
  const bounds = useMemo(() => (pins.length > 1 ? L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])).pad(0.2) : null), [pins]);

  useImperativeHandle(ref, () => ({
    zoomIn: () => map?.zoomIn(),
    zoomOut: () => map?.zoomOut(),
    goTo: (lat, lng, close) => map?.setView([lat, lng], close ? 15 : Math.max(map.getZoom(), 13), { animate: true }),
  }));

  return (
    <MapContainer
      key={pins.map((p) => p.id).join(',')}
      bounds={bounds ?? undefined}
      center={bounds ? undefined : pins[0] ? [pins[0].lat, pins[0].lng] : [13.05, 80.27]}
      zoom={bounds ? undefined : pins[0] ? 15 : 12}
      zoomControl={false}
      style={{ height: '100%', width: '100%', flex: 1 }}>
      <Grab onMap={setMap} />
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" maxZoom={19} />
      {pins.map((p) => {
        const sel = p.id === selectedId;
        return (
          <Marker
            key={`${p.id}-${sel}`}
            position={[p.lat, p.lng]}
            icon={L.divIcon({ className: '', html: pinHtml(p.label, sel), iconSize: [0, 0] })}
            zIndexOffset={sel ? 1000 : 0}
            eventHandlers={{ click: () => onSelect(p.id) }}
          />
        );
      })}
      {me ? <Marker position={[me.lat, me.lng]} icon={L.divIcon({ className: '', html: ME, iconSize: [0, 0] })} /> : null}
    </MapContainer>
  );
}
