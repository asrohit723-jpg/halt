// Web map: Leaflet + OpenStreetMap tiles, price-pill markers.
// @ts-expect-error CSS side-effect import (handled by Metro on web)
import 'leaflet/dist/leaflet.css';
import { useMemo } from 'react';
import { View } from 'react-native';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, Tooltip } from 'react-leaflet';

import { colors, radius } from '@/lib/theme';
import { pinHtml, type MapProps } from './mapTypes';

export type { MapPoint } from './mapTypes';

export default function Map({ points, height = 220, onSelect, selectedId, rounded = true }: MapProps) {
  const bounds = useMemo(() => L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), [points]);
  if (!points.length) return null;
  return (
    <View style={{ height, borderRadius: rounded ? radius.md : 0, overflow: 'hidden', borderWidth: rounded ? 1 : 0, borderColor: colors.border, marginBottom: 16 }}>
      <MapContainer
        key={points.map((p) => p.id).join(',')}
        bounds={points.length > 1 ? bounds.pad(0.25) : undefined}
        center={points.length === 1 ? [points[0].lat, points[0].lng] : undefined}
        zoom={points.length === 1 ? 15 : undefined}
        zoomControl={false}
        style={{ height: '100%', width: '100%' }}>
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
        {points.map((p) => (
          <Marker
            key={`${p.kind}-${p.id}`}
            position={[p.lat, p.lng]}
            icon={L.divIcon({ className: '', html: pinHtml(p, selectedId === p.id), iconSize: [0, 0] })}
            zIndexOffset={p.pill ? 1000 : 0}
            eventHandlers={{ click: () => onSelect?.(p.id) }}>
            {p.pill ? null : <Tooltip>{p.label}</Tooltip>}
          </Marker>
        ))}
      </MapContainer>
    </View>
  );
}
