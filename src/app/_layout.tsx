import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Notices } from '@/components/notices';
import { useReminderTap } from '@/components/reminder-tap';
import { watchZone } from '@/components/zone-watch';
import { startPro } from '@/lib/pro';
import { startReminders } from '@/lib/reminders';
import { sweepShares } from '@/lib/share';
import { F, useC } from '@/theme';

// A screen that throws while drawing shows "couldn't show this screen" with Try again, never a blank app (43dc).
export { ErrorBoundary } from '@/components/error-boundary';

export default function RootLayout() {
  const c = useC();
  const insets = useSafeAreaInsets();
  useReminderTap();
  // Launch: Pro from the App Store (the keychain copy works offline meanwhile), any backup copy left by a crash, and the
  // reminders worked out afresh (nothing is asked, and nothing set unless the person has turned them on).
  useEffect(() => {
    void startPro();
    sweepShares();
    startReminders();
    watchZone();
  }, []);
  const base = c.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: c.bg, card: c.bg, text: c.text, border: c.line, primary: c.accent } };
  const pushed = { headerShown: true, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false,
    headerTitleStyle: { fontFamily: F.serif, fontWeight: '600' as const }, headerBackButtonDisplayMode: 'minimal' as const };
  return (
    <GestureHandlerRootView style={{ flex: 1 }}><ThemeProvider value={theme}>
      <StatusBar style={c.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="colour" options={{ ...pushed, title: '', gestureEnabled: false }} />
        <Stack.Screen name="look" options={{ ...pushed, title: '', gestureEnabled: false }} />
        <Stack.Screen name="pictures" options={{ ...pushed, title: 'Pictures' }} />
        <Stack.Screen name="year" options={{ ...pushed, title: 'Your year' }} />
        <Stack.Screen name="settings" options={{ ...pushed, title: 'Settings' }} />
        <Stack.Screen name="privacy" options={{ ...pushed, title: 'Privacy' }} />
        <Stack.Screen name="pro" options={{ ...pushed, title: 'Petalday Pro' }} />
        <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
      </Stack>
      {/* What just happened, or what's wrong, over every screen (one place, so VoiceOver hears it once). It sits
          at the foot: at the top it covered the page's title and its back button. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 16, maxWidth: 616, alignSelf: 'center' }}><Notices /></View>
    </ThemeProvider></GestureHandlerRootView>
  );
}
