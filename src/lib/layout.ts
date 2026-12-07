// Website layout: on a computer-sized browser window Halt shows a top navigation bar, wider pages and a
// site footer; phones (iOS, Android and phone-sized browser windows) keep the app layout unchanged.
import { Platform, useWindowDimensions } from 'react-native';

/** From this width (px) the web app uses the desktop layout. */
export const WIDE_MIN = 960;
/** Widest a page's content gets on the website. */
export const SITE_MAX = 1240;

export const isWeb = Platform.OS === 'web';

/** True on the website in a desktop-sized window. Always false on phones. */
export function useWide() {
  const { width } = useWindowDimensions();
  return isWeb && width >= WIDE_MIN;
}
