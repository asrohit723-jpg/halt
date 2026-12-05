// Native map: Apple Maps on iOS (react-native-maps, no key needed in Expo Go) with price-pill markers;
// Leaflet + OpenStreetMap in a WebView on Android, so no Google key is required.
import { Platform, View } from 'react-native';
import { Text } from '@/lib/text';
import MapView, { Marker } from 'react-native-maps';
import { WebView } from 'react-native-webview';

import { colors, radius, shadowSm } from '@/lib/theme';
import { leafletHtml, PIN_COLORS, type MapProps } from './mapTypes';

export type { MapPoint } from './mapTypes';

export default function Map({ points, height = 220, onSelect, selectedId, rounded = true, focus = false }: MapProps) {
  if (!points.length) return null;
  const box = { height, borderRadius: rounded ? radius.md : 0, overflow: 'hidden' as const, borderWidth: rounded ? 1 : 0, borderColor: colors.border, marginBottom: 16 };
  if (Platform.OS === 'android') {
    return (
      <View style={box}>
        <WebView originWhitelist={['*']} source={{ html: leafletHtml(points) }} onMessage={(e) => onSelect?.(e.nativeEvent.data)} />
      </View>
    );
  }
  // focus: frame the closest three quarters of the points around their median, so one far-off spot
  // doesn't zoom the whole map out and pile the rest on top of each other.
  let framed = points;
  if (focus && points.length > 3) {
    const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const c = { lat: mid(points.map((p) => p.lat)), lng: mid(points.map((p) => p.lng)) };
    framed = [...points].sort((a, b) => Math.hypot(a.lat - c.lat, a.lng - c.lng) - Math.hypot(b.lat - c.lat, b.lng - c.lng)).slice(0, Math.ceil(points.length * 0.75));
  }
  const lats = framed.map((p) => p.lat);
  const lngs = framed.map((p) => p.lng);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.01, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.01, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
  };
  return (
    <View style={box}>
      {/* Keyed on the region: initialRegion is only read once, so a new set of points needs a fresh map. */}
      <MapView key={`${region.latitude.toFixed(4)},${region.longitude.toFixed(4)},${region.latitudeDelta.toFixed(4)}`} style={{ flex: 1 }} initialRegion={region}>
        {points.map((p) => {
          const sel = selectedId === p.id;
          return (
            <Marker key={`${p.kind}-${p.id}`} coordinate={{ latitude: p.lat, longitude: p.lng }} title={p.pill ? undefined : p.label} onPress={() => onSelect?.(p.id)} zIndex={p.pill ? 10 : 1}>
              {p.kind === 'me' ? (
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(26,115,232,0.2)', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={p.label}>
                  <View style={[{ width: 16, height: 16, borderRadius: 8, backgroundColor: PIN_COLORS.me, borderWidth: 3, borderColor: '#fff' }, shadowSm]} />
                </View>
              ) : p.pill ? (
                <View style={[{ backgroundColor: sel ? colors.ink : '#fff', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }, shadowSm]}>
                  <Text style={{ fontWeight: '700', fontSize: 12, color: sel ? '#fff' : colors.text }}>{p.pill}</Text>
                </View>
              ) : (
                <View style={[{ width: 30, height: 30, borderRadius: 15, backgroundColor: PIN_COLORS[p.kind], borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }, shadowSm]}>
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{p.kind === 'departure' ? '✈' : p.kind === 'stop' ? '●' : p.rank ?? ''}</Text>
                </View>
              )}
            </Marker>
          );
        })}
      </MapView>
    </View>
  );
}
