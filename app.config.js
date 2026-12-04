// Extends app.json. Over-the-air updates come from Halt's own server (the `app_update` Edge
// Function), so no Expo account is needed. The URL is built from EXPO_PUBLIC_SUPABASE_URL in .env,
// which keeps the project address out of the repo. Without it, updates stay off (embedded bundle only).
module.exports = ({ config }) => {
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  return {
    ...config,
    updates: {
      ...config.updates,
      ...(base ? { url: `${base}/functions/v1/app_update`, enabled: true } : { enabled: false }),
    },
  };
};
