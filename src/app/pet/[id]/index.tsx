import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { PetAvatar, PetForm, petAgeLabel, petDateRows, usePetId } from '../../../components/pet';
import { Button, cap, Card, Comment, H1, H2, Muted, s, Screen, Sheet, Text, theme } from '../../../components/ui';
import { unsyncAppointment } from '../../../lib/calendar';
import { daysBetween, fmtDateTime, parseYmd } from '../../../lib/util';
import { usePetData, useStore } from '../../../store/store';

/** A file in the pet's folder with a count, e.g. "photos/  12". */
function Stat({ value, label, color, onPress }: { value: string | number; label: string; color: string; onPress: () => void }) {
  return (
    <Card onPress={onPress} style={{ flex: 1, gap: 2, paddingVertical: 10 }}>
      <Text style={{ fontSize: 20, fontWeight: '700', color }}>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </Card>
  );
}

export default function Overview() {
  const id = usePetId();
  const data = usePetData(id);
  const { savePet, removePet } = useStore();
  const [editing, setEditing] = useState(false);
  const pet = data.pet;
  if (!pet) return null;

  const now = new Date();
  const nextAppt = data.appointments.find((a) => new Date(a.start) >= now);
  const activeGoals = data.goals.filter((g) => g.status === 'active').length;
  const activeToys = data.toys.filter((t) => !t.retiredAt).length;
  const dueSoon = data.records
    .filter((r) => r.expiresAt)
    .map((r) => ({ r, days: daysBetween(now, parseYmd(r.expiresAt) ?? now) }))
    .filter((x) => x.days <= 30)
    .sort((a, b) => a.days - b.days);

  const go = (tab: string) => router.navigate(`/pet/${pet.id}/${tab}`);

  const confirmDelete = () =>
    Alert.alert(`Delete ${pet.name}?`, 'This permanently removes the pet and all of its photos, training logs, toys and records from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          data.appointments.forEach((a) => unsyncAppointment(a.id));
          router.dismissTo('/');
          removePet(pet.id);
        },
      },
    ]);

  const details: [string, string | undefined][] = [
    ['Species', cap(pet.species)],
    ['Breed', pet.breed],
    ...petDateRows(pet),
    ['Sex', pet.sex && pet.sex !== 'unknown' ? cap(pet.sex) : undefined],
    ['Weight', pet.weight],
    ['Microchip', pet.microchip],
  ];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <PetAvatar pet={pet} size={72} />
        <View style={{ flex: 1, gap: 2 }}>
          <H1 color={pet.color}>{pet.name}</H1>
          <Comment>{[pet.breed ?? pet.species, petAgeLabel(pet)].filter(Boolean).join(' · ')}</Comment>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat value={data.photos.length} label="photos/" color={pet.color} onPress={() => go('photos')} />
        <Stat value={activeGoals} label="goals/" color={pet.color} onPress={() => go('training')} />
        <Stat value={activeToys} label="toys/" color={pet.color} onPress={() => go('toys')} />
      </View>

      {nextAppt && (
        <Card onPress={() => go('records')} style={{ gap: 2 }}>
          <H2>next appointment</H2>
          <Text style={{ fontWeight: '700' }}>{nextAppt.title}</Text>
          <Muted>{fmtDateTime(nextAppt.start)}</Muted>
        </Card>
      )}

      {dueSoon.length > 0 && (
        <Card onPress={() => go('records')}>
          <H2>Due soon</H2>
          {dueSoon.map(({ r, days }) => (
            <View key={r.id} style={s.rowBetween}>
              <Text style={{ color: theme.text, flex: 1 }}>{r.title}</Text>
              <Text style={{ color: days < 0 ? theme.danger : theme.warn, fontWeight: '700' }}>
                {days < 0 ? `${-days}d overdue` : days === 0 ? 'today' : `in ${days}d`}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <Card>
        <View style={s.rowBetween}>
          <Muted>{'---'}</Muted>
          <Button title="edit" variant="secondary" color={pet.color} small onPress={() => setEditing(true)} />
        </View>
        {/* Details as markdown front matter */}
        {details
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <Text key={k}>
              <Text style={{ color: theme.accent }}>{k.toLowerCase().replace(/\s+/g, '_')}: </Text>
              <Text>{v}</Text>
            </Text>
          ))}
        <Muted>{'---'}</Muted>
        {pet.notes ? <Text style={{ marginTop: 4 }}>{pet.notes}</Text> : null}
      </Card>

      <Button title={`Delete ${pet.name}`} icon="trash-outline" variant="ghost" onPress={confirmDelete} />

      <Sheet visible={editing} onClose={() => setEditing(false)} title={`Edit ${pet.name}`}>
        <PetForm
          initial={pet}
          onCancel={() => setEditing(false)}
          onSave={(p) => {
            savePet(p);
            setEditing(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}
