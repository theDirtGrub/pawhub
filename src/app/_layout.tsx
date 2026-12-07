import { DarkTheme, Link, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SyncBadge } from '../components/SyncBadge';
import { theme } from '../theme';
import { loadServerConfig } from '../lib/api';
import { loadDateFormat } from '../lib/dates';
import { loadFileIndex } from '../lib/files';
import { SyncProvider } from '../lib/sync';
import { StoreProvider, useStore } from '../store/store';

// A pairing link (pawhub-beta://pair?...) can open the app straight into settings;
// keep the home screen underneath it so "back" works.
export const unstable_settings = { anchor: 'index' };

// Device-local settings are read synchronously once, before first render.
loadServerConfig();
loadFileIndex();
loadDateFormat();

// Navigation chrome (headers, tab bar, transitions) in the skin's colours.
const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: theme.bg, card: theme.bg, text: theme.text, border: theme.border, primary: theme.primary },
};

function Gate() {
  const { ready } = useStore();
  if (!ready)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg }}>
        <ActivityIndicator color={theme.primary} />
      </View>
    );
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.bg },
        headerShadowVisible: false,
        headerTintColor: theme.primary,
        headerTitleStyle: { fontFamily: theme.mono, fontWeight: '700', color: theme.primary, fontSize: 16 },
        contentStyle: { backgroundColor: theme.bg },
        animation: 'fade',
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: '',
          headerRight: () => (
            <Link href="/settings" asChild>
              <SyncBadge />
            </Link>
          ),
        }}
      />
      <Stack.Screen name="settings" options={{ title: '~/.config/pawhub' }} />
      <Stack.Screen name="pet/new" options={{ title: '~/pets/new' }} />
      <Stack.Screen name="pet/[id]" options={{ title: '' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider value={navTheme}>
      <StoreProvider>
        <SyncProvider>
          <StatusBar style="light" />
          <Gate />
        </SyncProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
