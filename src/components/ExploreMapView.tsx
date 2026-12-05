// Full-screen map for Explore: rating pins, a selected pin, zoom and "show me". Apple Maps on iOS
// (react-native-maps); Leaflet + OpenStreetMap in a WebView on Android, so no Google key is needed.
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '@/lib/text';
import MapView, { Marker, type Region } from 'react-native-maps';
import { WebView } from 'react-native-webview';

import { colors, shadowSm } from '@/lib/theme';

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

/** Frames the closest three quarters of the pins, so one far-off spot doesn't shrink the rest. */
function frame(all: Pin[]): Region {
  if (!all.length) return { latitude: 13.05, longitude: 80.27, latitudeDelta: 0.08, longitudeDelta: 0.08 };
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const c = { lat: mid(all.map((p) => p.lat)), lng: mid(all.map((p) => p.lng)) };
  const pins = all.length > 3 ? [...all].sort((a, b) => Math.hypot(a.lat - c.lat, a.lng - c.lng) - Math.hypot(b.lat - c.lat, b.lng - c.lng)).slice(0, Math.ceil(all.length * 0.75)) : all;
  const lats = pins.map((p) => p.lat);
  const lngs = pins.map((p) => p.lng);
  return {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.015, (Math.max(...lats) - Math.min(...lats)) * 1.5),
    longitudeDelta: Math.max(0.015, (Math.max(...lngs) - Math.min(...lngs)) * 1.5),
  };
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
  const map = useRef<MapView>(null);
  // WebView's class typings don't accept a ref under React 19's JSX types; we only need injectJavaScript.
  const web = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const region = useRef<Region>(frame(pins));
  const initial = useMemo(() => frame(pins), [pins]);

  useImperativeHandle(ref, () => ({
    zoomIn: () => {
      if (Platform.OS === 'android') return web.current?.injectJavaScript('halt.zoom(1);true;');
      const r = region.current;
      map.current?.animateToRegion({ ...r, latitudeDelta: r.latitudeDelta / 2, longitudeDelta: r.longitudeDelta / 2 }, 250);
    },
    zoomOut: () => {
      if (Platform.OS === 'android') return web.current?.injectJavaScript('halt.zoom(-1);true;');
      const r = region.current;
      map.current?.animateToRegion({ ...r, latitudeDelta: Math.min(r.latitudeDelta * 2, 60), longitudeDelta: Math.min(r.longitudeDelta * 2, 60) }, 250);
    },
    goTo: (lat, lng, close) => {
      if (Platform.OS === 'android') return web.current?.injectJavaScript(`halt.go(${lat},${lng},${close ? 15 : 0});true;`);
      const r = region.current;
      // Moving between spots keeps a street-to-district zoom; "show me" zooms in close.
      const d = close ? 0.02 : Math.max(r.latitudeDelta, 0.04);
      map.current?.animateToRegion({ latitude: lat, longitude: lng, latitudeDelta: d, longitudeDelta: close ? 0.02 : Math.max(r.longitudeDelta, 0.04) }, 300);
    },
  }));

  // Android: keep the highlighted pin in step with the carousel without reloading the page.
  useEffect(() => {
    if (Platform.OS === 'android') web.current?.injectJavaScript(`window.halt&&halt.select(${JSON.stringify(selectedId)});true;`);
  }, [selectedId]);

  if (Platform.OS === 'android') {
    return (
      <WebView
        ref={web as never}
        style={{ flex: 1 }}
        originWhitelist={['*']}
        source={{ html: leaflet(pins, me) }}
        onMessage={(e) => onSelect(e.nativeEvent.data)}
      />
    );
  }

  return (
    <MapView
      ref={map}
      key={`${initial.latitude.toFixed(3)},${initial.longitude.toFixed(3)},${initial.latitudeDelta.toFixed(3)}`}
      style={{ flex: 1 }}
      initialRegion={initial}
      showsUserLocation={!!me}
      showsCompass={false}
      onRegionChangeComplete={(r) => (region.current = r)}>
      {pins.map((p) => {
        const sel = p.id === selectedId;
        return (
          <Marker key={p.id} coordinate={{ latitude: p.lat, longitude: p.lng }} onPress={() => onSelect(p.id)} zIndex={sel ? 20 : 1} tracksViewChanges={false}>
            <View style={[{ backgroundColor: sel ? colors.ink : '#fff', borderRadius: 999, paddingHorizontal: sel ? 12 : 9, paddingVertical: sel ? 7 : 5 }, shadowSm]}>
              <Text style={{ fontWeight: '800', fontSize: sel ? 14 : 13, color: sel ? '#fff' : colors.text }}>{p.label}</Text>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

/** Leaflet page for Android with a small `halt` API the app drives (zoom, go, select). */
function leaflet(pins: Pin[], me: { lat: number; lng: number } | null) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{height:100%;margin:0}.p{transform:translate(-50%,-50%);display:inline-block;white-space:nowrap;border-radius:999px;padding:5px 9px;font:800 13px -apple-system,system-ui,sans-serif;background:#fff;color:#222;box-shadow:0 2px 6px rgba(0,0,0,.25)}.p.s{background:#222;color:#fff;padding:7px 12px;font-size:14px}.me{width:16px;height:16px;border-radius:8px;background:#1F5FBF;border:3px solid #fff;box-shadow:0 0 0 6px rgba(31,95,191,.25);transform:translate(-50%,-50%)}</style>
</head><body><div id="m"></div><script>
var pins=${JSON.stringify(pins).replace(/</g, '\\u003c')};var me=${JSON.stringify(me)};
var map=L.map('m',{zoomControl:false,attributionControl:true});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var mk={};var b=[];
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';'})}
pins.forEach(function(p){var el='<div class="p" id="p'+p.id+'">'+esc(p.label)+'</div>';
var m=L.marker([p.lat,p.lng],{icon:L.divIcon({className:'',html:el,iconSize:[0,0]})}).addTo(map);
m.on('click',function(){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(p.id)});mk[p.id]=m;b.push([p.lat,p.lng]);});
if(me){L.marker([me.lat,me.lng],{icon:L.divIcon({className:'',html:'<div class="me"></div>',iconSize:[0,0]})}).addTo(map);}
if(b.length===1)map.setView(b[0],15);else if(b.length)map.fitBounds(b,{padding:[40,40]});else map.setView([13.05,80.27],12);
window.halt={zoom:function(d){d>0?map.zoomIn():map.zoomOut()},go:function(a,o,z){map.setView([a,o],z||map.getZoom(),{animate:true})},
select:function(id){pins.forEach(function(p){var e=document.getElementById('p'+p.id);if(e)e.className=p.id===id?'p s':'p';});}};
</script></body></html>`;
}
