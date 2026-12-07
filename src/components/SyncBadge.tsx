import { Pressable, PressableProps } from 'react-native';
import { SyncPhase, useSync } from '../lib/sync';
import { IconName, Text, theme } from './ui';

export const PHASE_INFO: Record<SyncPhase, { icon: IconName; color: string; label: string }> = {
  local: { icon: 'phone-portrait-outline', color: theme.muted, label: 'Local' },
  unpaired: { icon: 'cloud-offline-outline', color: theme.muted, label: 'Not connected' },
  idle: { icon: 'cloud-done-outline', color: theme.good, label: 'Synced' },
  syncing: { icon: 'sync-outline', color: theme.primary, label: 'Syncing' },
  offline: { icon: 'cloud-offline-outline', color: theme.warn, label: 'Offline' },
  error: { icon: 'alert-circle-outline', color: theme.danger, label: 'Sync error' },
};

/** Header button showing sync state; opens the Home server settings. */
export function SyncBadge(props: PressableProps) {
  const { status } = useSync();
  const info = PHASE_INFO[status.phase];
  const pending = status.pendingRecords + status.pendingFiles;
  return (
    <Pressable {...props} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, marginRight: 8 }}>
      <Text style={{ color: info.color, fontSize: 12 }}>
        [● {info.label.toLowerCase()}
        {pending > 0 && status.phase !== 'syncing' && status.phase !== 'local' ? ` +${pending}` : ''}]
      </Text>
    </Pressable>
  );
}
