import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { usePetId } from '../../../components/pet';
import { Bar, Button, cap, Card, Chips, DateField, Empty, Field, H2, Muted, Pill, s, Screen, Segmented, Sheet, Text, theme } from '../../../components/ui';
import { FileImage } from '../../../components/FileImage';
import { discardFile, pickPhotos, takePhoto } from '../../../lib/files';
import { dateHint, daysBetween, fmtDate, isValidYmd, nowIso, parseYmd, todayYmd, uid } from '../../../lib/util';
import { usePetData, useStore } from '../../../store/store';
import { Draft, Pet, RetireReason, Toy, ToyType } from '../../../store/types';

const TYPES: ToyType[] = ['chew', 'plush', 'ball', 'rope', 'tug', 'squeaky', 'puzzle', 'interactive', 'other'];
const REASONS: RetireReason[] = ['destroyed', 'worn out', 'lost', 'lost interest', 'unsafe', 'other'];
const TYPE_EMOJI: Record<ToyType, string> = { chew: '🦴', plush: '🧸', ball: '🎾', rope: '🪢', tug: '💪', squeaky: '🐤', puzzle: '🧩', interactive: '🤖', other: '🎁' };

const ageDays = (t: Toy) => Math.max(1, daysBetween(parseYmd(t.acquiredAt) ?? new Date(), t.retiredAt ? parseYmd(t.retiredAt) ?? new Date() : new Date()));
const lastPlay = (t: Toy) => (t.plays.length ? t.plays[t.plays.length - 1] : undefined);

export default function Toys() {
  const id = usePetId();
  const { pet, toys } = usePetData(id);
  const { upsert } = useStore();
  const [tab, setTab] = useState<'active' | 'retired' | 'insights'>('active');
  const [editing, setEditing] = useState<Toy | 'new' | null>(null);
  if (!pet) return null;

  const active = toys.filter((t) => !t.retiredAt).sort((a, b) => (lastPlay(b) ?? '').localeCompare(lastPlay(a) ?? ''));
  const retired = toys.filter((t) => t.retiredAt).sort((a, b) => (b.retiredAt ?? '').localeCompare(a.retiredAt ?? ''));

  const logPlay = (t: Toy) => upsert('toys', { ...t, plays: [...t.plays, nowIso()] });

  return (
    <Screen>
      <Segmented
        color={pet.color}
        value={tab}
        onChange={setTab}
        options={[
          { key: 'active', label: `In use (${active.length})` },
          { key: 'retired', label: `Retired (${retired.length})` },
          { key: 'insights', label: 'Insights' },
        ]}
      />

      {tab === 'active' && (
        <>
          <Button title="Add toy" icon="add" color={pet.color} onPress={() => setEditing('new')} />
          {active.length === 0 && <Empty icon="football-outline" title="No toys yet" body="Add toys and tap “Played” whenever they get used. Over time you'll see which types get loved and which last." />}
          {active.map((t) => {
            const lp = lastPlay(t);
            const idle = lp ? daysBetween(new Date(lp), new Date()) : ageDays(t);
            return (
              <Card key={t.id} onPress={() => setEditing(t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <ToyThumb toy={t} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '700', color: theme.text }}>{t.name}</Text>
                  <Muted style={{ fontSize: 13 }}>
                    {cap(t.type)} · {t.plays.length} play{t.plays.length === 1 ? '' : 's'} · {ageDays(t)}d old
                  </Muted>
                  {idle >= 14 && <Pill text={lp ? `Not played in ${idle}d` : 'Never played'} color={theme.warn} />}
                </View>
                <Button title="Played" icon="add" small variant="secondary" color={pet.color} onPress={() => logPlay(t)} />
              </Card>
            );
          })}
        </>
      )}

      {tab === 'retired' &&
        (retired.length === 0 ? (
          <Empty icon="archive-outline" title="Nothing retired yet" body="When a toy gets destroyed or ignored, retire it from its edit screen. That's what powers the durability stats." />
        ) : (
          retired.map((t) => (
            <Card key={t.id} onPress={() => setEditing(t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <ToyThumb toy={t} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: '700', color: theme.text }}>{t.name}</Text>
                <Muted style={{ fontSize: 13 }}>
                  Lasted {ageDays(t)} days · {t.plays.length} plays
                </Muted>
              </View>
              <Pill text={t.retireReason ?? 'retired'} color={t.retireReason === 'destroyed' ? theme.danger : theme.muted} />
            </Card>
          ))
        ))}

      {tab === 'insights' && <ToyInsights pet={pet} toys={toys} />}

      {editing && <ToyForm pet={pet} initial={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function ToyThumb({ toy }: { toy: Pick<Toy, 'type' | 'photoFileId'> }) {
  if (toy.photoFileId) return <FileImage fileId={toy.photoFileId} style={{ width: 48, height: 48, borderRadius: 2 }} />;
  return (
    <View style={{ width: 48, height: 48, borderRadius: 2, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 24 }}>{TYPE_EMOJI[toy.type]}</Text>
    </View>
  );
}

function ToyInsights({ pet, toys }: { pet: Pet; toys: Toy[] }) {
  const rows = useMemo(() => {
    return TYPES.map((type) => {
      const list = toys.filter((t) => t.type === type);
      if (!list.length) return null;
      const retired = list.filter((t) => t.retiredAt);
      const plays = list.reduce((n, t) => n + t.plays.length, 0);
      const weeks = list.reduce((n, t) => n + ageDays(t) / 7, 0);
      const avgLife = retired.length ? retired.reduce((n, t) => n + ageDays(t), 0) / retired.length : null;
      const destroyed = retired.filter((t) => t.retireReason === 'destroyed').length;
      const ignored = retired.filter((t) => t.retireReason === 'lost interest').length;
      const spend = list.reduce((n, t) => n + (t.cost ?? 0), 0);
      return { type, count: list.length, plays, perWeek: plays / Math.max(weeks, 1 / 7), avgLife, destroyed, ignored, spend, retired: retired.length };
    }).filter((x): x is NonNullable<typeof x> => !!x);
  }, [toys]);

  if (toys.length === 0) return <Empty icon="analytics-outline" title="No toys yet" body="Add some toys first." />;

  const maxPlay = Math.max(...rows.map((r) => r.perWeek), 0.01);
  const lifeRows = rows.filter((r) => r.avgLife !== null);
  const maxLife = Math.max(...lifeRows.map((r) => r.avgLife ?? 0), 1);
  const favourite = [...rows].sort((a, b) => b.perWeek - a.perWeek)[0];
  const durable = [...lifeRows].sort((a, b) => (b.avgLife ?? 0) - (a.avgLife ?? 0))[0];

  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1 }}>
          <Muted style={{ fontSize: 12 }}>MOST LOVED</Muted>
          <Text style={[s.h2, { color: pet.color }]}>
            {TYPE_EMOJI[favourite.type]} {cap(favourite.type)}
          </Text>
          <Muted style={{ fontSize: 12 }}>{favourite.perWeek.toFixed(1)} plays/week</Muted>
        </Card>
        <Card style={{ flex: 1 }}>
          <Muted style={{ fontSize: 12 }}>MOST DURABLE</Muted>
          {durable ? (
            <>
              <Text style={[s.h2, { color: pet.color }]}>
                {TYPE_EMOJI[durable.type]} {cap(durable.type)}
              </Text>
              <Muted style={{ fontSize: 12 }}>lasts ~{Math.round(durable.avgLife ?? 0)} days</Muted>
            </>
          ) : (
            <Muted style={{ fontSize: 12 }}>Retire a toy to see this</Muted>
          )}
        </Card>
      </View>

      <Card style={{ gap: 12 }}>
        <H2>How much each type gets used</H2>
        {rows.map((r) => (
          <Bar key={r.type} label={`${TYPE_EMOJI[r.type]} ${cap(r.type)}`} value={r.perWeek} max={maxPlay} color={pet.color} right={`${r.perWeek.toFixed(1)}/wk · ${r.count} toy${r.count === 1 ? '' : 's'}`} />
        ))}
      </Card>

      {lifeRows.length > 0 && (
        <Card style={{ gap: 12 }}>
          <H2>How long each type lasts</H2>
          {lifeRows.map((r) => (
            <View key={r.type} style={{ gap: 2 }}>
              <Bar label={`${TYPE_EMOJI[r.type]} ${cap(r.type)}`} value={r.avgLife ?? 0} max={maxLife} color={theme.good} right={`~${Math.round(r.avgLife ?? 0)} days`} />
              <Muted style={{ fontSize: 12 }}>
                {r.retired} retired: {r.destroyed} destroyed, {r.ignored} ignored
                {r.spend > 0 ? ` · $${(r.spend / Math.max(r.plays, 1)).toFixed(2)} per play` : ''}
              </Muted>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

function ToyForm({ pet, initial, onClose }: { pet: Pet; initial?: Toy; onClose: () => void }) {
  const { upsert, remove } = useStore();
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<ToyType>(initial?.type ?? 'chew');
  const [brand, setBrand] = useState(initial?.brand ?? '');
  const [cost, setCost] = useState(initial?.cost != null ? String(initial.cost) : '');
  const [acquiredAt, setAcquiredAt] = useState(initial?.acquiredAt ?? todayYmd());
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [photoFileId, setPhotoFileId] = useState(initial?.photoFileId);
  const [retireReason, setRetireReason] = useState<RetireReason | undefined>(initial?.retireReason);

  const build = (): Draft<'toys'> | null => {
    if (!name.trim()) {
      Alert.alert('Name the toy');
      return null;
    }
    if (!isValidYmd(acquiredAt)) {
      Alert.alert('Check the date', dateHint());
      return null;
    }
    return {
      id: initial?.id ?? uid(),
      petId: pet.id,
      name: name.trim(),
      type,
      brand: brand.trim() || undefined,
      cost: cost ? Number(cost.replace(/[^0-9.]/g, '')) || undefined : undefined,
      acquiredAt,
      notes: notes.trim() || undefined,
      photoFileId,
      plays: initial?.plays ?? [],
      retiredAt: initial?.retiredAt,
      retireReason: initial?.retireReason,
    };
  };

  const save = () => {
    const t = build();
    if (!t) return;
    upsert('toys', t);
    onClose();
  };

  const retire = () => {
    const t = build();
    if (!t) return;
    if (!retireReason) return Alert.alert('Pick a reason', 'Why is this toy being retired?');
    upsert('toys', { ...t, retiredAt: todayYmd(), retireReason });
    onClose();
  };

  const replacePhoto = (next: string | null | undefined) => {
    if (!next) return;
    if (photoFileId !== initial?.photoFileId) discardFile(photoFileId);
    setPhotoFileId(next);
  };

  const photo = () =>
    Alert.alert('Toy photo', undefined, [
      { text: 'Take photo', onPress: async () => replacePhoto(await takePhoto(pet.id)) },
      { text: 'Choose from gallery', onPress: async () => replacePhoto((await pickPhotos(pet.id, false))[0]) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <Sheet visible onClose={onClose} title={initial ? initial.name : 'Add toy'}>
      <Pressable onPress={photo} style={{ alignSelf: 'center', alignItems: 'center', gap: 4 }}>
        <ToyThumb toy={{ type, photoFileId }} />
        <Text style={{ color: pet.color, fontWeight: '600' }}>{photoFileId ? 'Change photo' : 'Add photo'}</Text>
      </Pressable>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Blue Kong" />
      <View style={{ gap: 6 }}>
        <Text style={s.label}>type:</Text>
        <Chips options={TYPES} value={type} onChange={setType} color={pet.color} />
      </View>
      <Field label="Brand" value={brand} onChangeText={setBrand} placeholder="optional" />
      <Field label="Cost" value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="optional, e.g. 12.99" />
      <DateField label="Got it on" value={acquiredAt} onChange={setAcquiredAt} />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Where you bought it, size…" />
      {initial && (
        <Card>
          <Muted>
            {initial.plays.length} plays logged{initial.plays.length ? ` · last ${fmtDate(lastPlay(initial))}` : ''}
          </Muted>
        </Card>
      )}
      <Button title="Save" icon="checkmark" color={pet.color} onPress={save} />

      {initial && !initial.retiredAt && (
        <Card style={{ gap: 10 }}>
          <H2>Retire this toy</H2>
          <Chips options={REASONS} value={retireReason} onChange={setRetireReason} color={theme.danger} />
          <Button title="Retire" icon="archive-outline" variant="secondary" color={theme.danger} onPress={retire} />
        </Card>
      )}
      {initial?.retiredAt && (
        <Button
          title="Bring back into rotation"
          icon="refresh"
          variant="secondary"
          color={pet.color}
          onPress={() => {
            const t = build();
            if (t) upsert('toys', { ...t, retiredAt: undefined, retireReason: undefined });
            onClose();
          }}
        />
      )}
      {initial && (
        <Button
          title="Delete toy"
          variant="ghost"
          icon="trash-outline"
          onPress={() =>
            Alert.alert('Delete toy?', 'Deleting removes it from your stats. Retire it instead to keep the history.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  remove('toys', initial.id);
                  discardFile(initial.photoFileId);
                  onClose();
                },
              },
            ])
          }
        />
      )}
    </Sheet>
  );
}
