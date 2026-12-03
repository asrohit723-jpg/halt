// Web map: Leaflet + OpenStreetMap tiles.
// @ts-expect-error CSS side-effect import (handled by Metro on web)
import 'leaflet/dist/leaflet.css';
import { useMemo } from 'react';
import { View } from 'react-native';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, Tooltip } from 'react-leaflet';

import { colors, radius } from '@/lib/theme';
import { PIN_COLORS, type MapProps } from './mapTypes';

export type { MapPoint } from './mapTypes';

export default function Map({ points, height = 220, onSelect }: MapProps) {
  const bounds = useMemo(() => L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), [points]);
  if (!points.length) return null;
  return (
    <View style={{ height, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, marginBottom: 12 }}>
      <MapContainer
        key={points.map((p) => p.id).join(',')}
        bounds={points.length > 1 ? bounds.pad(0.2) : undefined}
        center={points.length === 1 ? [points[0].lat, points[0].lng] : undefined}
        zoom={points.length === 1 ? 15 : undefined}
        zoomControl={false}
        style={{ height: '100%', width: '100%' }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
        {points.map((p) => {
          const t = p.rank ? String(p.rank) : p.kind === 'departure' ? '✈' : p.kind === 'stop' ? '•' : '';
          const icon = L.divIcon({
            className: '',
            html: `<div style="background:${PIN_COLORS[p.kind]};color:#fff;font:700 12px -apple-system,sans-serif;padding:3px 7px;border-radius:14px;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3);white-space:nowrap">${t}</div>`,
          });
          return (
            <Marker key={`${p.kind}-${p.id}`} position={[p.lat, p.lng]} icon={icon} eventHandlers={{ click: () => onSelect?.(p.id) }}>
              <Tooltip>{p.label}</Tooltip>
            </Marker>
          );
        })}
      </MapContainer>
    </View>
  );
}
