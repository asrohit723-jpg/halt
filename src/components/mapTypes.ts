export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: 'spot' | 'departure' | 'stop' | 'me';
  rank?: number;
}

export interface MapProps {
  points: MapPoint[];
  height?: number;
  onSelect?: (id: string) => void;
}

export const PIN_COLORS: Record<MapPoint['kind'], string> = {
  spot: '#2F49D1',
  departure: '#C0262D',
  stop: '#A15C00',
  me: '#1B7F4B',
};

export function leafletHtml(points: MapPoint[]) {
  const data = JSON.stringify(points);
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{height:100%;margin:0}.pin{border-radius:14px;color:#fff;font:700 12px -apple-system,sans-serif;padding:3px 7px;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}</style>
</head><body><div id="m"></div><script>
var pts=${data};var colors=${JSON.stringify(PIN_COLORS)};
var map=L.map('m',{zoomControl:false,attributionControl:true});
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var b=[];pts.forEach(function(p){var t=p.rank?String(p.rank):(p.kind==='departure'?'✈':p.kind==='stop'?'•':'');
var icon=L.divIcon({className:'',html:'<div class="pin" style="background:'+colors[p.kind]+'">'+t+'</div>'});
var mk=L.marker([p.lat,p.lng],{icon:icon}).addTo(map).bindTooltip(p.label);
mk.on('click',function(){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(p.id)});b.push([p.lat,p.lng]);});
if(b.length===1)map.setView(b[0],15);else if(b.length)map.fitBounds(b,{padding:[30,30]});
</script></body></html>`;
}
