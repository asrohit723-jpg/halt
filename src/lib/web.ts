// Web build only: full URL of an app route on the hosted web app. The web app can live under a path
// (GitHub Pages serves it at /halt/), set at build time with EXPO_PUBLIC_WEB_BASE.
export function webUrl(path: string): string {
  const base = (process.env.EXPO_PUBLIC_WEB_BASE ?? '').replace(/\/$/, '');
  return `${window.location.origin}${base}/${path.replace(/^\//, '')}`;
}
