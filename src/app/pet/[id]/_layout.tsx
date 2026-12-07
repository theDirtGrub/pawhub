import { Ionicons } from '@expo/vector-icons';
import { Stack, Tabs } from 'expo-router';

import { PetIdContext, usePetId } from '../../../components/pet';
import { IconName, Screen, Text, theme } from '../../../components/ui';
import { usePetData } from '../../../store/store';

// Each pet gets its own set of tabs. To add a new area later (e.g. Food,
// Health log, Walks), drop a new file in this folder and add a Tabs.Screen.
// Tabs are labelled like files in the pet's folder.
const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'index.md', icon: 'document-text-outline' },
  { name: 'photos', title: 'photos/', icon: 'folder-outline' },
  { name: 'training', title: 'train.md', icon: 'document-text-outline' },
  { name: 'toys', title: 'toys.md', icon: 'document-text-outline' },
  { name: 'records', title: 'records/', icon: 'folder-outline' },
];

export default function PetTabsLayout() {
  const id = usePetId();
  const { pet } = usePetData(id);

  if (!pet)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Not found' }} />
        <Text>This pet no longer exists.</Text>
      </Screen>
    );

  return (
    <PetIdContext.Provider value={pet.id}>
      <Stack.Screen options={{ title: `~/pets/${pet.name.toLowerCase().replace(/\s+/g, '-')}` }} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: pet.color,
          tabBarInactiveTintColor: theme.muted,
          tabBarStyle: { backgroundColor: theme.bg, borderTopColor: theme.border, borderTopWidth: 1 },
          tabBarLabelStyle: { fontFamily: theme.mono, fontSize: 10 },
          tabBarIconStyle: { marginBottom: -2 },
          sceneStyle: { backgroundColor: theme.bg },
        }}
      >
        {TABS.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              tabBarIcon: ({ color }) => <Ionicons name={t.icon} color={color as string} size={18} />,
            }}
          />
        ))}
      </Tabs>
    </PetIdContext.Provider>
  );
}
