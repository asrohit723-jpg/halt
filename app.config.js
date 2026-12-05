// Extends app.json. Over-the-air updates come from Halt's own server (the `app_update` Edge
// Function), so no Expo account is needed. The URL is built from EXPO_PUBLIC_SUPABASE_URL in .env,
// which keeps the project address out of the repo. Without it, updates stay off (embedded bundle only).
module.exports = ({ config }) => {
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  // Web build for a sub-path host (GitHub Pages: /halt). Native builds don't set it.
  const webBase = process.env.HALT_WEB_BASE;
  return {
    ...config,
    ...(webBase ? { experiments: { ...config.experiments, baseUrl: webBase } } : {}),
    updates: {
      ...config.updates,
      ...(base ? { url: `${base}/functions/v1/app_update`, enabled: true } : { enabled: false }),
    },
  };
};
