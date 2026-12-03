// Native map: Apple Maps on iOS (react-native-maps, no key needed in Expo Go) with price-pill markers;
// Leaflet + OpenStreetMap in a WebView on Android, so no Google key is required.
import { Platform, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { WebView } from 'react-native-webview';

import { colors, radius, shadowSm } from '@/lib/theme';
import { leafletHtml, PIN_COLORS, type MapProps } from './mapTypes';

export type { MapPoint } from './mapTypes';

export default function Map({ points, height = 220, onSelect, selectedId, rounded = true }: MapProps) {
  if (!points.length) return null;
  const box = { height, borderRadius: rounded ? radius.md : 0, overflow: 'hidden' as const, borderWidth: rounded ? 1 : 0, borderColor: colors.border, marginBottom: 16 };
  if (Platform.OS === 'android') {
    return (
      <View style={box}>
        <WebView originWhitelist={['*']} source={{ html: leafletHtml(points) }} onMessage={(e) => onSelect?.(e.nativeEvent.data)} />
      </View>
    );
  }
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.01, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.01, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
  };
  return (
    <View style={box}>
      <MapView style={{ flex: 1 }} initialRegion={region}>
        {points.map((p) => {
          const sel = selectedId === p.id;
          return (
            <Marker key={`${p.kind}-${p.id}`} coordinate={{ latitude: p.lat, longitude: p.lng }} title={p.pill ? undefined : p.label} onPress={() => onSelect?.(p.id)} zIndex={p.pill ? 10 : 1}>
              {p.pill ? (
                <View style={[{ backgroundColor: sel ? colors.ink : '#fff', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }, shadowSm]}>
                  <Text style={{ fontWeight: '700', fontSize: 13, color: sel ? '#fff' : colors.text }}>{p.pill}</Text>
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
