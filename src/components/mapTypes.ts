export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: 'spot' | 'departure' | 'stop' | 'me';
  rank?: number;
  /** Text shown in a pill marker (e.g. a price). */
  pill?: string;
}

export interface MapProps {
  points: MapPoint[];
  height?: number;
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  rounded?: boolean;
  /** Frame where most points are rather than all of them (iOS). */
  focus?: boolean;
}

export const PIN_COLORS: Record<MapPoint['kind'], string> = {
  spot: '#222222',
  departure: '#5E1224',
  stop: '#6A6A6A',
  me: '#1A73E8',
};

/** "You are here": a blue dot with a white ring and a soft halo, like the system maps. */
export const ME_DOT_HTML =
  '<div style="transform:translate(-50%,-50%);width:16px;height:16px;border-radius:8px;background:#1A73E8;border:3px solid #fff;box-shadow:0 0 0 7px rgba(26,115,232,.22),0 1px 4px rgba(0,0,0,.3)"></div>';

const esc = (x: string) => x.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Marker HTML for Leaflet (web and the Android WebView): white price pills, round icons for places. */
export function pinHtml(p: MapPoint, selected = false) {
  if (p.kind === 'me') return ME_DOT_HTML;
  if (p.pill) {
    const bg = selected ? '#222222' : '#ffffff';
    const fg = selected ? '#ffffff' : '#222222';
    return `<div style="transform:translate(-50%,-50%);display:inline-block;background:${bg};color:${fg};font:700 12px -apple-system,system-ui,sans-serif;padding:4px 8px;border-radius:999px;box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap">${esc(p.pill)}</div>`;
  }
  const icon = p.kind === 'departure' ? '✈' : p.kind === 'stop' ? '●' : p.rank ? String(p.rank) : '';
  return `<div style="transform:translate(-50%,-50%);width:30px;height:30px;border-radius:15px;background:${PIN_COLORS[p.kind]};color:#fff;display:flex;align-items:center;justify-content:center;font:700 13px -apple-system,system-ui,sans-serif;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25)">${icon}</div>`;
}

export function leafletHtml(points: MapPoint[]) {
  const data = JSON.stringify(points).replace(/</g, '\\u003c'); // a spot name can't close the script tag
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{height:100%;margin:0}.pin{border-radius:14px;color:#fff;font:700 12px -apple-system,sans-serif;padding:3px 7px;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}</style>
</head><body><div id="m"></div><script>
var pts=${data};var colors=${JSON.stringify(PIN_COLORS)};
var map=L.map('m',{zoomControl:false,attributionControl:true});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var html=${JSON.stringify(Object.fromEntries(points.map((p) => [p.id + p.kind, pinHtml(p)]))).replace(/</g, '\\u003c')};
var b=[];pts.forEach(function(p){
var icon=L.divIcon({className:'',html:html[p.id+p.kind],iconSize:[0,0]});
var mk=L.marker([p.lat,p.lng],{icon:icon}).addTo(map).bindTooltip(String(p.label).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';'}));
mk.on('click',function(){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(p.id)});b.push([p.lat,p.lng]);});
if(b.length===1)map.setView(b[0],15);else if(b.length)map.fitBounds(b,{padding:[30,30]});
</script></body></html>`;
}

