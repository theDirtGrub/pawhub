// App home: a terminal. "start terminal" types out ./pawhub.sh, prints a boot
// log built from your real data, then clears into a file tree whose pets/
// folder opens with a cascade.
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { petAgeLabel } from '../components/pet';
import { SplashArt, useArt } from '../components/splashArt';
import { Button, cap, H2, Muted, s, Text, theme } from '../components/ui';
import { versionLabel } from '../lib/appInfo';
import { CALENDAR_SYNC } from '../lib/calendar';
import { useSync } from '../lib/sync';
import { daysBetween, fmtDateTime, parseYmd } from '../lib/util';
import { useLive } from '../store/store';

// Survives navigating into a pet and back, so the boot only plays once per launch.
const session = { booted: false, petsOpen: false };

const PROMPT = 'pawhub@home:~$ ';
const COMMAND = './pawhub.sh --boot';
const TYPE_MS = 55;
const LINE_MS = 170;
const CASCADE_MS = 75;
const LINE_WIDTH = 26; // label + dot leader width, keeps rows aligned in monospace

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');
const leader = (label: string) => `${label} `.padEnd(LINE_WIDTH, '.');

type Phase = 'idle' | 'typing' | 'log' | 'ready';
type LogLine = { tag?: 'ok' | 'warn' | '--'; label?: string; value?: string; plain?: string; color?: string; progress?: true };


function useBlink(ms = 530) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setInterval(() => setOn((v) => !v), ms);
    return () => clearInterval(t);
  }, [ms]);
  return on;
}

export default function Terminal() {
  const pets = useLive('pets');
  const records = useLive('records');
  const photos = useLive('photos');
  const appointments = useLive('appointments');
  const { status } = useSync();

  const [phase, setPhase] = useState<Phase>(session.booted ? 'ready' : 'idle');
  const [typed, setTyped] = useState(0);
  const [lineCount, setLineCount] = useState(0);
  const [progress, setProgress] = useState(0);
  const [open, setOpen] = useState(session.petsOpen);
  const [shown, setShown] = useState(session.petsOpen ? pets.length + 1 : 0);
  const cursor = useBlink();
  const art = useArt();

  const now = new Date();
  const dueSoon = records.filter((r) => r.expiresAt && daysBetween(now, parseYmd(r.expiresAt) ?? now) <= 30).length;
  const upcoming = appointments
    .filter((a) => a.start >= now.toISOString())
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 3);

  // Boot log, built from real data.
  const log: LogLine[] = useMemo(() => {
    const sync =
      status.phase === 'local'
        ? { tag: 'ok' as const, value: 'local only' }
        : status.phase === 'idle'
        ? { tag: 'ok' as const, value: 'synced' }
        : status.phase === 'unpaired'
          ? { tag: '--' as const, value: 'not paired' }
          : status.phase === 'offline'
            ? { tag: 'warn' as const, value: 'offline' }
            : status.phase === 'syncing'
              ? { tag: 'ok' as const, value: 'syncing' }
              : { tag: 'warn' as const, value: 'error' };
    const lines: LogLine[] = [
      { plain: `pawhub ${versionLabel()} · local-first pet records`, color: theme.muted },
      { tag: 'ok', label: 'mount /data', value: 'done' },
      { tag: 'ok', label: 'load pets', value: `${pets.length} found` },
      { tag: 'ok', label: 'index records', value: String(records.length) },
      { tag: 'ok', label: 'index photos', value: String(photos.length) },
      CALENDAR_SYNC ? { tag: 'ok', label: 'calendar bridge', value: 'ready' } : { tag: '--', label: 'calendar bridge', value: 'off' },
      { label: status.phase === 'local' ? 'storage' : 'sync home server', ...sync },
      { progress: true },
    ];
    if (dueSoon > 0) lines.push({ tag: 'warn', plain: `${dueSoon} record${dueSoon === 1 ? '' : 's'} due within 30 days` });
    lines.push({ plain: '>> session ready', color: theme.primary });
    return lines;
  }, [pets.length, records.length, photos.length, status.phase, dueSoon]);

  const finish = () => {
    session.booted = true;
    setPhase('ready');
  };

  // Typing the command.
  useEffect(() => {
    if (phase !== 'typing') return;
    const t =
      typed < COMMAND.length ? setTimeout(() => setTyped((n) => n + 1), TYPE_MS) : setTimeout(() => setPhase('log'), 350);
    return () => clearTimeout(t);
  }, [phase, typed]);

  // Printing the log; the progress line fills before moving on.
  useEffect(() => {
    if (phase !== 'log') return;
    const current = log[lineCount - 1];
    let t: ReturnType<typeof setTimeout>;
    if (current?.progress && progress < 10) t = setTimeout(() => setProgress((p) => p + 1), 55);
    else if (lineCount < log.length) t = setTimeout(() => setLineCount((n) => n + 1), LINE_MS);
    else t = setTimeout(finish, 700);
    return () => clearTimeout(t);
  }, [phase, lineCount, progress, log]);

  // Cascade the pets folder open one row at a time.
  const total = pets.length + 1; // + mkdir row
  useEffect(() => {
    if (phase !== 'ready' || !open || shown >= total) return;
    const t = setTimeout(() => setShown((n) => n + 1), CASCADE_MS);
    return () => clearTimeout(t);
  }, [phase, open, shown, total]);

  // Back to the start screen; the boot plays again from "start terminal".
  const cdHome = () => {
    session.booted = false;
    session.petsOpen = false;
    setOpen(false);
    setShown(0);
    setPhase('idle');
  };

  const togglePets = () => {
    const next = !open;
    session.petsOpen = next;
    setShown(0);
    setOpen(next);
  };

  const header = <Stack.Screen options={{ title: phase === 'ready' ? '~' : '' }} />;

  // ---- splash ----
  if (phase === 'idle')
    return (
      <View style={[s.screen, { alignItems: 'center', justifyContent: 'center', gap: 28, padding: 24 }]}>
        {header}
        <View style={{ alignItems: 'center', gap: 12 }}>
          <SplashArt name={art} />
          <Text style={[headerText, { fontSize: 22, letterSpacing: 4 }]}>pawhub</Text>
        </View>
        <Pressable
          onPress={() => {
            setTyped(0);
            setLineCount(0);
            setProgress(0);
            setPhase('typing');
          }}
          hitSlop={16}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, padding: 8 })}
        >
          <Text style={headerText}>
            {'> start terminal'}
            <Text style={[headerText, { opacity: cursor ? 1 : 0 }]}>█</Text>
          </Text>
        </Pressable>
        <Muted style={{ fontSize: 12 }}>{`// ${pets.length} pet${pets.length === 1 ? '' : 's'} on this device`}</Muted>
      </View>
    );

  // ---- boot sequence ----
  if (phase === 'typing' || phase === 'log')
    return (
      <Pressable style={[s.screen, { padding: 14 }]} onPress={finish}>
        {header}
        <Text style={mono12}>
          <Text style={[mono12, { color: theme.primary }]}>{PROMPT}</Text>
          {COMMAND.slice(0, typed)}
          {phase === 'typing' && <Text style={[mono12, { opacity: cursor ? 1 : 0 }]}>█</Text>}
        </Text>
        <View style={{ marginTop: 6, gap: 3 }}>
          {log.slice(0, lineCount).map((l, i) => (
            <LogRow key={i} line={l} progress={progress} />
          ))}
        </View>
        <Muted style={{ position: 'absolute', bottom: 24, left: 14, fontSize: 11 }}>{'// tap to skip'}</Muted>
      </Pressable>
    );

  // ---- file system ----
  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 14, paddingBottom: 48, gap: 14 }}>
      {header}
      <View>
        <Text style={mono12}>
          <Text style={[mono12, { color: theme.primary }]}>{PROMPT}</Text>
          tree ~
        </Text>
        <Text style={{ color: theme.primary, marginTop: 6 }}>~/</Text>

        <Pressable onPress={togglePets} style={({ pressed }) => [{ flexDirection: 'row', paddingVertical: 8 }, pressed && { backgroundColor: theme.card }]}>
          <Text style={{ color: theme.border }}>└── </Text>
          <Text style={{ color: theme.primary, fontWeight: '700' }}>{open ? '▾ ' : '▸ '}pets/</Text>
          <Muted style={{ marginLeft: 10 }}>{`${pets.length} item${pets.length === 1 ? '' : 's'}`}</Muted>
        </Pressable>

        {open &&
          [...pets.map((p) => ({ kind: 'pet' as const, p })), { kind: 'mkdir' as const }].slice(0, shown).map((row, i) => {
            const last = i === total - 1;
            const branch = `    ${last ? '└── ' : '├── '}`;
            if (row.kind === 'mkdir')
              return (
                <Pressable key="mkdir" onPress={() => router.push('/pet/new')} style={({ pressed }) => [treeRow, pressed && { backgroundColor: theme.card }]}>
                  <Text style={{ color: theme.border }}>{branch}</Text>
                  <Text style={{ color: theme.primary }}>+ mkdir new-pet</Text>
                </Pressable>
              );
            const pet = row.p;
            return (
              <Pressable key={pet.id} onPress={() => router.push(`/pet/${pet.id}`)} style={({ pressed }) => [treeRow, pressed && { backgroundColor: theme.card }]}>
                <Text style={{ color: theme.border }}>{branch}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: pet.color, fontWeight: '700' }}>{slug(pet.name)}/</Text>
                  <Muted style={{ fontSize: 12 }}>{[pet.breed ?? cap(pet.species), petAgeLabel(pet)].filter(Boolean).join(' · ')}</Muted>
                </View>
              </Pressable>
            );
          })}
        {!open && <Muted style={{ fontSize: 12, marginTop: 4 }}>{'// tap pets/ to open'}</Muted>}
      </View>

      {upcoming.length > 0 && (
        <View style={{ gap: 6 }}>
          <H2>upcoming</H2>
          {upcoming.map((a) => {
            const pet = pets.find((p) => p.id === a.petId);
            return (
              <Pressable key={a.id} onPress={() => router.push(`/pet/${a.petId}/records`)} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ color: theme.muted }}>-</Text>
                <View style={{ flex: 1 }}>
                  <Text>
                    <Text style={{ color: pet?.color ?? theme.primary }}>{pet ? slug(pet.name) : '?'}</Text>
                    <Text>: {a.title}</Text>
                  </Text>
                  <Muted>{fmtDateTime(a.start)}</Muted>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={{ marginTop: 18, alignItems: 'flex-start' }}>
        <Button title="cd home" variant="ghost" small onPress={cdHome} />
        <Muted style={{ fontSize: 11 }}>{'// back to the start screen'}</Muted>
      </View>
    </ScrollView>
  );
}

function LogRow({ line, progress }: { line: LogLine; progress: number }) {
  if (line.progress)
    return (
      <Text style={mono12}>
        {'build tree '}
        <Text style={[mono12, { color: theme.primary }]}>{'█'.repeat(progress)}</Text>
        <Text style={[mono12, { color: theme.border }]}>{'░'.repeat(10 - progress)}</Text>
        {` ${progress * 10}%`}
      </Text>
    );
  const tagColor = line.tag === 'ok' ? theme.good : line.tag === 'warn' ? theme.warn : theme.muted;
  return (
    <Text style={[mono12, line.color ? { color: line.color } : null]}>
      {line.tag && <Text style={[mono12, { color: tagColor }]}>{`[${line.tag.padStart(3).padEnd(4)}] `}</Text>}
      {line.plain ?? `${leader(line.label ?? '')} `}
      {line.value && <Text style={[mono12, { color: tagColor }]}>{line.value}</Text>}
    </Text>
  );
}

// Same look as the navigation header titles.
const headerText = { fontFamily: theme.mono, fontWeight: '700' as const, color: theme.primary, fontSize: 16 };
const mono12 = { fontSize: 12, lineHeight: 17 };
const treeRow = { flexDirection: 'row' as const, paddingVertical: 7 };
