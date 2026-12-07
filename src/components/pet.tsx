import { useLocalSearchParams } from 'expo-router';
import React, { createContext, useContext, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../lib/alert';
import { discardFile, pickPhotos, takePhoto } from '../lib/files';
import { ageFrom, dateHint, fmtDate, isValidYmd, nowIso, PET_COLORS, SPECIES_EMOJI, uid } from '../lib/util';
import { Draft, Pet, Species } from '../store/types';
import { FileImage } from './FileImage';
import { Button, Chips, DateField, Field, s, Segmented, Text, theme } from './ui';

/**
 * The pet tabs layout provides the pet id to every tab. Tab presses don't carry
 * the parent route's [id] param, so screens must not rely on their own params.
 */
export const PetIdContext = createContext<string | undefined>(undefined);

export function usePetId() {
  const fromLayout = useContext(PetIdContext);
  const { id } = useLocalSearchParams<{ id: string }>();
  return fromLayout ?? (Array.isArray(id) ? id[0] : id);
}

/** "3 yrs" from a birthday, or "with you 2 yrs" from a gotcha day. */
export function petAgeLabel(pet: Pick<Pet, 'birthday' | 'gotchaDay' | 'dateKind'>) {
  if (pet.dateKind === 'gotcha') {
    const d = ageFrom(pet.gotchaDay);
    return d ? `with you ${d}` : null;
  }
  return ageFrom(pet.birthday);
}

/** Detail rows for whichever dates are set, lead date first. */
export function petDateRows(pet: Pick<Pet, 'birthday' | 'gotchaDay' | 'dateKind'>): [string, string][] {
  const rows: [string, string][] = [];
  if (pet.birthday) rows.push(['Birthday', `${fmtDate(pet.birthday)} (${ageFrom(pet.birthday) ?? '?'})`]);
  if (pet.gotchaDay) rows.push(['Gotcha day', `${fmtDate(pet.gotchaDay)} (with you ${ageFrom(pet.gotchaDay) ?? '?'})`]);
  return pet.dateKind === 'gotcha' ? rows.reverse() : rows;
}

export function PetAvatar({ pet, size = 56 }: { pet: Pick<Pet, 'avatarFileId' | 'species' | 'color'>; size?: number }) {
  if (pet.avatarFileId) return <FileImage fileId={pet.avatarFileId} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: pet.color + '33', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.5 }}>{SPECIES_EMOJI[pet.species] ?? '🐾'}</Text>
    </View>
  );
}

const SPECIES: Species[] = ['dog', 'cat', 'bird', 'rabbit', 'reptile', 'fish', 'other'];

/** Create / edit form for a pet. */
export function PetForm({ initial, onSave, onCancel }: { initial?: Pet; onSave: (p: Draft<'pets'>) => void; onCancel?: () => void }) {
  const [id] = useState(initial?.id ?? uid());
  const [name, setName] = useState(initial?.name ?? '');
  const [species, setSpecies] = useState<Species>(initial?.species ?? 'dog');
  const [breed, setBreed] = useState(initial?.breed ?? '');
  const [birthday, setBirthday] = useState(initial?.birthday ?? '');
  const [gotchaDay, setGotchaDay] = useState(initial?.gotchaDay ?? '');
  const [dateKind, setDateKind] = useState<'birthday' | 'gotcha'>(initial?.dateKind ?? 'birthday');
  const [sex, setSex] = useState<Pet['sex']>(initial?.sex ?? 'unknown');
  const [weight, setWeight] = useState(initial?.weight ?? '');
  const [microchip, setMicrochip] = useState(initial?.microchip ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [color, setColor] = useState(() => initial?.color ?? PET_COLORS[Math.floor(Math.random() * PET_COLORS.length)]);
  const [avatarFileId, setAvatarFileId] = useState(initial?.avatarFileId);

  const replaceAvatar = (next: string | null | undefined) => {
    if (!next) return;
    if (avatarFileId !== initial?.avatarFileId) discardFile(avatarFileId); // an unsaved earlier pick
    setAvatarFileId(next);
  };

  const chooseAvatar = () =>
    Alert.alert('Profile photo', undefined, [
      { text: 'Take photo', onPress: async () => replaceAvatar(await takePhoto(id)) },
      { text: 'Choose from gallery', onPress: async () => replaceAvatar((await pickPhotos(id, false))[0]) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const save = () => {
    if (!name.trim()) return Alert.alert('Name required', 'Give your pet a name.');
    if (birthday && !isValidYmd(birthday)) return Alert.alert('Check birthday', dateHint());
    if (gotchaDay && !isValidYmd(gotchaDay)) return Alert.alert('Check gotcha day', dateHint());
    onSave({
      id,
      petId: id,
      name: name.trim(),
      species,
      breed: breed.trim() || undefined,
      birthday: birthday || undefined,
      gotchaDay: gotchaDay || undefined,
      dateKind,
      sex,
      weight: weight.trim() || undefined,
      microchip: microchip.trim() || undefined,
      notes: notes.trim() || undefined,
      color,
      avatarFileId,
      createdAt: initial?.createdAt ?? nowIso(),
    });
  };

  return (
    <View style={{ gap: 16 }}>
      <Pressable onPress={chooseAvatar} style={{ alignItems: 'center', gap: 6 }}>
        <PetAvatar pet={{ avatarFileId, species, color }} size={96} />
        <Text style={{ color, fontWeight: '700' }}>{avatarFileId ? 'Change photo' : 'Add photo'}</Text>
      </Pressable>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Biscuit" autoFocus={!initial} />
      <View style={{ gap: 6 }}>
        <Text style={s.label}>species:</Text>
        <Chips options={SPECIES} value={species} onChange={setSpecies} color={color} />
      </View>
      <Field label="Breed" value={breed} onChangeText={setBreed} placeholder="e.g. Golden Retriever mix" />
      <View style={{ gap: 8 }}>
        <Segmented
          color={color}
          value={dateKind}
          onChange={setDateKind}
          options={[
            { key: 'birthday', label: '🎂 Birthday' },
            { key: 'gotcha', label: '🏡 Gotcha day' },
          ]}
        />
        {dateKind === 'birthday' ? (
          <DateField key="birthday" label="Birthday" value={birthday} onChange={setBirthday} optional />
        ) : (
          <DateField key="gotcha" label="Gotcha day (adoption date)" value={gotchaDay} onChange={setGotchaDay} optional />
        )}
      </View>
      <View style={{ gap: 6 }}>
        <Text style={s.label}>sex:</Text>
        <Chips options={['male', 'female', 'unknown'] as const} value={sex} onChange={setSex} color={color} />
      </View>
      <Field label="Weight" value={weight} onChangeText={setWeight} placeholder="e.g. 28 lb" />
      <Field label="Microchip #" value={microchip} onChangeText={setMicrochip} placeholder="optional" />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Allergies, quirks, favourite things…" />
      <View style={{ gap: 6 }}>
        <Text style={s.label}>colour:</Text>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {PET_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: c === color ? 3 : 0, borderColor: theme.text }}
            />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {onCancel && <Button title="Cancel" variant="secondary" color={color} onPress={onCancel} style={{ flex: 1 }} />}
        <Button title={initial ? 'Save changes' : 'Create pet'} color={color} onPress={save} style={{ flex: 1 }} icon="checkmark" />
      </View>
    </View>
  );
}
