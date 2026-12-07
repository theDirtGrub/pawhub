import { Ionicons } from '@expo/vector-icons';
import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Alert } from '../lib/alert';
import { PHASE_INFO } from '../components/SyncBadge';
import { DATE_FORMAT_LABEL, DateFormat, formatDate, setDateFormat, useDateFormat } from '../lib/dates';
import { Button, Card, Chips, Field, H2, Muted, s, Screen, Segmented, Text, theme } from '../components/ui';
import { ApiError, getServerConfig, health, normalizeBaseUrl, onServerConfigChange, pair, setServerConfig } from '../lib/api';
import { freeUpSpace, getStoragePrefs, localUsage, setStoragePrefs, useFileIndexVersion } from '../lib/files';
import { versionLabel } from '../lib/appInfo';
import { exportData } from '../lib/exportData';
import { appIconSupported, setAppIcon, useAppIcon } from '../lib/appIcon';
import { IS_BETA, setStorageMode, StorageMode, useStorageMode } from '../lib/storageMode';
import { useSync } from '../lib/sync';
import { fmtDateTime, todayYmd } from '../lib/util';
import { useStore } from '../store/store';
import { ART_LABELS, ART_NAMES, ArtName, setArt, SplashArt, useArt } from '../components/splashArt';
import { setSkin, SKINS, SkinName, skinName } from '../theme';

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

function useServerConfig() {
  const [cfg, setCfg] = useState(getServerConfig());
  useEffect(() => onServerConfigChange(() => setCfg(getServerConfig())), []);
  return cfg;
}

export default function Settings() {
  const cfg = useServerConfig();
  const { status, syncNow } = useSync();
  const { resetSync, state } = useStore();
  const [exporting, setExporting] = useState(false);
  useFileIndexVersion();
  const dateFormat = useDateFormat();
  const art = useArt();
  const icon = useAppIcon();
  const prefs = getStoragePrefs();
  const usage = localUsage();
  const mode = useStorageMode();
  const server = mode === 'server';

  const [url, setUrl] = useState(cfg?.baseUrl ?? '');
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [reachable, setReachable] = useState<string | null>(null);

  const test = async () => {
    setChecking(true);
    setReachable(null);
    try {
      const h = await health(normalizeBaseUrl(url));
      setReachable(`Connected · server v${h.version}`);
    } catch (e) {
      setReachable(e instanceof ApiError && e.code === 'offline' ? "Can't reach that address" : `Error: ${String(e)}`);
    } finally {
      setChecking(false);
    }
  };

  const doPair = async () => {
    const base = normalizeBaseUrl(url);
    if (!base) return Alert.alert('Enter your server address');
    if (!code.trim()) return Alert.alert('Enter the pairing code', 'It is printed in the server logs: docker compose logs pawhub');
    setChecking(true);
    try {
      const res = await pair(base, code, Device.deviceName ?? Device.modelName ?? 'Phone');
      const previous = getServerConfig()?.serverId;
      // Different (or first) server: push everything this phone has.
      if (previous !== res.serverId) resetSync();
      setServerConfig({ baseUrl: base, token: res.token, deviceId: res.deviceId, serverId: res.serverId });
      setCode('');
      Alert.alert('Paired', 'This phone is now syncing with your home server.');
    } catch (e) {
      const msg =
        e instanceof ApiError
          ? e.status === 401
            ? 'That code is wrong or expired. Run "pawhub-cli pair" on the server for a new one.'
            : e.status === 429
              ? 'Too many attempts. Wait a few minutes and try again.'
              : e.message
          : String(e);
      Alert.alert("Couldn't pair", msg);
    } finally {
      setChecking(false);
    }
  };

  const unpair = () =>
    Alert.alert('Disconnect this phone?', 'Your data stays on this phone and on the server. Changes stop syncing until you pair again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: () => setServerConfig(null) },
    ]);

  const doExport = async () => {
    setExporting(true);
    try {
      const r = await exportData(state);
      if (r.missing > 0)
        Alert.alert('Export saved', `${r.records} records and ${r.files} files. ${r.missing} files are only on your server and were not included.`);
    } catch (e) {
      Alert.alert("Couldn't export", e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  };

  const info = PHASE_INFO[status.phase];

  return (
    <Screen>
      <Card>
        <View style={s.row}>
          <Ionicons name={info.icon} size={26} color={info.color} />
          <View style={{ flex: 1 }}>
            <Text style={[s.h2, { color: info.color }]}>{info.label}</Text>
            {cfg && server && <Muted style={{ fontSize: 13 }}>{cfg.baseUrl}</Muted>}
          </View>
        </View>
        {status.error && server && <Text style={{ color: theme.danger }}>{status.error}</Text>}
        {!IS_BETA && (
          <Chips<StorageMode>
            options={['local', 'server']}
            labels={{ local: 'local only', server: 'home server' }}
            value={mode}
            onChange={setStorageMode}
          />
        )}
        {!server && (
          <Muted style={{ fontSize: 12 }}>
            {IS_BETA
              ? '// everything is saved on this phone only. nothing is sent anywhere. use "export my data" below now and then to keep a copy.'
              : cfg
                ? '// everything is saved on this phone. syncing is paused; your server pairing is kept.'
                : '// everything is saved on this phone. nothing is sent anywhere.'}
          </Muted>
        )}
        {cfg && server && (
          <>
            <Muted style={{ fontSize: 13 }}>
              {status.lastSyncAt ? `Last synced ${fmtDateTime(status.lastSyncAt)}` : 'Not synced yet this session'}
              {status.pendingRecords + status.pendingFiles > 0
                ? ` · ${status.pendingRecords} change${status.pendingRecords === 1 ? '' : 's'}, ${status.pendingFiles} file${status.pendingFiles === 1 ? '' : 's'} waiting`
                : ''}
            </Muted>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Sync now" icon="sync" small onPress={syncNow} disabled={status.phase === 'syncing'} style={{ flex: 1 }} />
              <Button title="Disconnect" icon="log-out-outline" small variant="secondary" color={theme.danger} onPress={unpair} style={{ flex: 1 }} />
            </View>
          </>
        )}
        {!cfg && server && <Muted>Everything is saved on this phone. Connect your home server to back it up and keep your photos and documents there.</Muted>}
      </Card>

      {!cfg && server && (
        <Card style={{ gap: 14 }}>
          <H2>Connect to your server</H2>
          <Field
            label="Server address"
            value={url}
            onChangeText={setUrl}
            placeholder="https://pawhub.your-tailnet.ts.net"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            hint="Your server's Tailscale address. Tailscale must be connected on this phone. LAN mode: http://192.168.1.20:8787"
          />
          <Button title={checking ? 'Checking…' : 'Test connection'} variant="secondary" small onPress={test} disabled={checking || !url} />
          {reachable && <Muted style={{ fontSize: 13 }}>{reachable}</Muted>}
          <Field
            label="Pairing code"
            value={code}
            onChangeText={setCode}
            placeholder="8 characters from the server logs"
            autoCapitalize="characters"
            autoCorrect={false}
            hint='Find it with "docker compose logs pawhub", or run "pawhub-cli pair" for a new one.'
          />
          <Button title="Pair this phone" icon="link" onPress={doPair} disabled={checking} />
        </Card>
      )}

      <Card style={{ gap: 12 }}>
        <H2>skin</H2>
        <Chips<SkinName>
          options={Object.keys(SKINS) as SkinName[]}
          value={skinName}
          onChange={(v) => setSkin(v)}
        />
        <Muted style={{ fontSize: 12 }}>{'// green or grey text. the app restarts to apply it.'}</Muted>
        <H2>home screen</H2>
        <Chips<ArtName> options={ART_NAMES} labels={ART_LABELS} value={art} onChange={setArt} />
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <SplashArt name={art} size={12} />
        </View>
        <Muted style={{ fontSize: 12 }}>{'// picture shown above "start terminal".'}</Muted>
        {appIconSupported() && (
          <>
            <H2>app icon</H2>
            <Chips<ArtName>
              options={ART_NAMES}
              labels={ART_LABELS}
              value={icon}
              onChange={(v) =>
                setAppIcon(v).catch((e) => Alert.alert("Couldn't change the icon", e instanceof Error ? e.message : String(e)))
              }
            />
            {icon !== art && <Button title="match home screen" variant="ghost" small onPress={() => setAppIcon(art).catch(() => {})} />}
            <Muted style={{ fontSize: 12 }}>
              {'// launcher icon. it can take a few seconds to update, and some launchers drop a home screen shortcut; add it again from the app drawer.'}
            </Muted>
          </>
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <H2>Date format</H2>
        <Segmented<DateFormat>
          value={dateFormat}
          onChange={setDateFormat}
          options={[
            { key: 'MDY', label: `${DATE_FORMAT_LABEL.MDY} (US)` },
            { key: 'DMY', label: DATE_FORMAT_LABEL.DMY },
          ]}
        />
        <Muted style={{ fontSize: 12 }}>
          Today shows as {formatDate(todayYmd(), dateFormat)}. Only changes how dates look and how you type them. US-format paperwork
          (MM-DD-YYYY) is read correctly on import either way.
        </Muted>
      </Card>

      <Card style={{ gap: 12 }}>
        <H2>Storage on this phone</H2>
        <Muted>
          {usage.count} file{usage.count === 1 ? '' : 's'} stored locally ({mb(usage.bytes)})
        </Muted>
        {server && (
          <>
        <View style={s.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '600', color: theme.text }}>Keep full-size photos</Text>
            <Muted style={{ fontSize: 12 }}>Off: after upload, the phone shows server thumbnails and downloads full size when you open a photo.</Muted>
          </View>
          <Switch value={prefs.keepPhotoOriginals} onValueChange={(v) => setStoragePrefs({ keepPhotoOriginals: v })} trackColor={{ true: theme.primary }} />
        </View>
        <View style={s.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '600', color: theme.text }}>Keep documents offline</Text>
            <Muted style={{ fontSize: 12 }}>Vet papers and certificates stay on the phone so you have them at the clinic.</Muted>
          </View>
          <Switch value={prefs.keepDocuments} onValueChange={(v) => setStoragePrefs({ keepDocuments: v })} trackColor={{ true: theme.primary }} />
        </View>
        <Button
          title="Free up space now"
          icon="trash-bin-outline"
          variant="secondary"
          small
          disabled={!cfg}
          onPress={() => {
            const r = freeUpSpace();
            Alert.alert('Done', `Removed ${r.count} local file${r.count === 1 ? '' : 's'} (${mb(r.bytes)}) already saved on your server.`);
          }}
        />
        <Muted style={{ fontSize: 12 }}>Only files already uploaded to your server are removed.</Muted>
          </>
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <H2>your data</H2>
        <Button title={exporting ? 'exporting…' : 'export my data'} onPress={doExport} disabled={exporting} />
        <Muted style={{ fontSize: 12 }}>
          {'// saves every pet, record, photo and document into one .json file. keep it on your drive or email it to yourself. pawhub cannot read it back in yet.'}
        </Muted>
      </Card>

      <Muted style={{ fontSize: 11, textAlign: 'center', marginBottom: 8 }}>{`// pawhub ${versionLabel()}`}</Muted>
    </Screen>
  );
}
