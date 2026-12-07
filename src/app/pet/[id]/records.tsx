import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { usePetId } from '../../../components/pet';
import { Button, Card, Chips, DateField, Empty, Field, H2, IconButton, IconName, Input, Muted, Pill, s, Screen, Segmented, Sheet, Text, theme } from '../../../components/ui';
import { FileImage } from '../../../components/FileImage';
import { CALENDAR_SYNC, isOnPhoneCalendar, syncAppointment, unsyncAppointment } from '../../../lib/calendar';
import { discardFile, importDocuments, openFile, scanDocument } from '../../../lib/files';
import { dateHint, daysBetween, fmtDate, fmtDateTime, isValidYmd, nowIso, parseYmd, todayYmd, toYmd, uid } from '../../../lib/util';
import { usePetData, useStore } from '../../../store/store';
import { Appointment, Attachment, Pet, PetRecord, RecordCategory } from '../../../store/types';

const CATS: RecordCategory[] = ['vet', 'vaccination', 'medication', 'adoption', 'insurance', 'license', 'other'];
const CAT_ICON: Record<RecordCategory, IconName> = {
  vet: 'medkit',
  vaccination: 'shield-checkmark',
  medication: 'bandage',
  adoption: 'home',
  insurance: 'umbrella',
  license: 'id-card',
  other: 'document',
};
const CAT_LABEL: Partial<Record<RecordCategory, string>> = { vet: 'Vet visit' };
const APPT_TYPES = ['Vet checkup', 'Vaccination', 'Dental', 'Grooming', 'Surgery', 'Follow-up'];

export default function Records() {
  const id = usePetId();
  const { pet, records, appointments } = usePetData(id);
  const [tab, setTab] = useState<'docs' | 'appts'>('docs');
  const [recordSheet, setRecordSheet] = useState<PetRecord | Partial<PetRecord> | null>(null);
  const [apptSheet, setApptSheet] = useState<Appointment | 'new' | null>(null);
  if (!pet) return null;

  return (
    <Screen>
      <Segmented
        color={pet.color}
        value={tab}
        onChange={setTab}
        options={[
          { key: 'docs', label: `Documents (${records.length})` },
          { key: 'appts', label: 'Appointments' },
        ]}
      />
      {tab === 'docs' ? (
        <Documents pet={pet} records={records} onOpen={setRecordSheet} />
      ) : (
        <Appointments pet={pet} appointments={appointments} onOpen={setApptSheet} onRecordVisit={(a) => {
          setTab('docs');
          setRecordSheet({ category: 'vet', title: a.title, date: toYmd(new Date(a.start)), provider: a.location, notes: a.notes });
        }} />
      )}
      {recordSheet && <RecordForm pet={pet} initial={recordSheet} onClose={() => setRecordSheet(null)} />}
      {apptSheet && <AppointmentForm pet={pet} initial={apptSheet === 'new' ? undefined : apptSheet} onClose={() => setApptSheet(null)} />}
    </Screen>
  );
}

// ---------- Documents ----------

function Documents({ pet, records, onOpen }: { pet: Pet; records: PetRecord[]; onOpen: (r: PetRecord | Partial<PetRecord>) => void }) {
  const [cat, setCat] = useState<RecordCategory | 'all'>('all');
  const [q, setQ] = useState('');
  const shown = records.filter(
    (r) =>
      (cat === 'all' || r.category === cat) &&
      (!q || `${r.title} ${r.provider ?? ''} ${r.notes ?? ''}`.toLowerCase().includes(q.toLowerCase())),
  );
  const usedCats = CATS.filter((c) => records.some((r) => r.category === c));

  const quickAdd = async (how: 'scan' | 'file') => {
    const files = how === 'scan' ? [await scanDocument(pet.id)].filter((a): a is Attachment => !!a) : await importDocuments(pet.id);
    if (files.length) onOpen({ attachments: files, source: how, title: how === 'file' ? files[0].name.replace(/\.[^.]+$/, '') : '' });
  };

  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Scan" icon="scan" color={pet.color} onPress={() => quickAdd('scan')} style={{ flex: 1 }} />
        <Button title="Import" icon="folder-open" variant="secondary" color={pet.color} onPress={() => quickAdd('file')} style={{ flex: 1 }} />
        <Button title="Note" icon="create" variant="secondary" color={pet.color} onPress={() => onOpen({})} style={{ flex: 1 }} />
      </View>
      <Pressable
        onPress={() =>
          Alert.alert(
            'Importing from email',
            'For now: open the email in Gmail, save the attachment (PDF or image) to your phone, then tap Import here.\n\nAutomatic inbox scanning for vet invoices and vaccine certificates is on the roadmap.',
          )
        }
        style={[s.row, { paddingHorizontal: 4 }]}
      >
        <Ionicons name="mail-outline" size={16} color={theme.muted} />
        <Muted style={{ fontSize: 13 }}>Got paperwork by email? Tap here.</Muted>
      </Pressable>

      {records.length > 0 && (
        <>
          <Input value={q} onChangeText={setQ} placeholder="Search records" />
          {usedCats.length > 1 && (
            <Chips options={['all', ...usedCats] as const} value={cat} onChange={setCat} color={pet.color} labels={{ all: 'All', ...CAT_LABEL }} />
          )}
        </>
      )}

      {records.length === 0 && (
        <Empty icon="folder-open-outline" title="No records yet" body="Scan adoption papers, vet invoices, vaccine certificates and insurance policies so they're always on hand." />
      )}

      {shown.map((r) => {
        const days = r.expiresAt ? daysBetween(new Date(), parseYmd(r.expiresAt) ?? new Date()) : null;
        return (
          <Card key={r.id} onPress={() => onOpen(r)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 40, height: 40, borderRadius: 2, borderWidth: 1, borderColor: pet.color + '66', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={CAT_ICON[r.category]} size={20} color={pet.color} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '700', color: theme.text }}>{r.title}</Text>
              <Muted style={{ fontSize: 13 }}>{[fmtDate(r.date), r.provider].filter(Boolean).join(' · ')}</Muted>
              {days !== null && (
                <Pill
                  text={days < 0 ? `Expired ${-days}d ago` : `Due ${fmtDate(r.expiresAt)}`}
                  color={days < 0 ? theme.danger : days <= 30 ? theme.warn : theme.muted}
                />
              )}
            </View>
            {r.attachments.length > 0 && (
              <View style={s.row}>
                <Ionicons name="attach" size={16} color={theme.muted} />
                <Muted style={{ fontSize: 12 }}>{r.attachments.length}</Muted>
              </View>
            )}
          </Card>
        );
      })}
    </>
  );
}

const openAttachment = (a: Attachment) => openFile(a.fileId, a.name, a.mimeType);

function RecordForm({ pet, initial, onClose }: { pet: Pet; initial: PetRecord | Partial<PetRecord>; onClose: () => void }) {
  const { upsert, remove } = useStore();
  const existing = 'id' in initial && initial.id ? (initial as PetRecord) : undefined;
  const [category, setCategory] = useState<RecordCategory>(initial.category ?? 'vet');
  const [title, setTitle] = useState(initial.title ?? '');
  const [date, setDate] = useState(initial.date ?? todayYmd());
  const [provider, setProvider] = useState(initial.provider ?? '');
  const [expiresAt, setExpiresAt] = useState(initial.expiresAt ?? '');
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [attachments, setAttachments] = useState<Attachment[]>(initial.attachments ?? []);

  const save = () => {
    if (!title.trim()) return Alert.alert('Give this record a title', 'e.g. "Rabies vaccine" or "Adoption contract"');
    if (!isValidYmd(date)) return Alert.alert('Check the date', dateHint());
    if (expiresAt && !isValidYmd(expiresAt)) return Alert.alert('Check the due date', dateHint());
    upsert('records', {
      id: existing?.id ?? uid(),
      petId: pet.id,
      category,
      title: title.trim(),
      date,
      provider: provider.trim() || undefined,
      expiresAt: expiresAt || undefined,
      notes: notes.trim() || undefined,
      attachments,
      source: initial.source ?? 'manual',
    });
    onClose();
  };

  const addFiles = async (how: 'scan' | 'file') => {
    const files = how === 'scan' ? [await scanDocument(pet.id)].filter((a): a is Attachment => !!a) : await importDocuments(pet.id);
    setAttachments((cur) => [...cur, ...files]);
  };

  return (
    <Sheet visible onClose={onClose} title={existing ? 'Record' : 'New record'}>
      <View style={{ gap: 6 }}>
        <Text style={s.label}>type:</Text>
        <Chips options={CATS} value={category} onChange={setCategory} color={pet.color} labels={CAT_LABEL} />
      </View>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Annual checkup, Rabies vaccine" />
      <DateField label="Date" value={date} onChange={setDate} />
      <Field
        label={category === 'adoption' ? 'Shelter / breeder' : category === 'insurance' ? 'Insurer' : 'Clinic / provider'}
        value={provider}
        onChangeText={setProvider}
        placeholder="optional"
      />
      <DateField label={category === 'insurance' ? 'Renewal date' : 'Next due / expires'} value={expiresAt} onChange={setExpiresAt} optional />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Diagnosis, dosage, cost, policy number…" />

      <View style={{ gap: 8 }}>
        <Text style={s.label}>attachments:</Text>
        {attachments.map((a, i) => (
          <Card key={a.fileId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
            {a.mimeType?.startsWith('image/') ? (
              <FileImage fileId={a.fileId} width={200} style={{ width: 40, height: 40, borderRadius: 2 }} />
            ) : (
              <Ionicons name="document-text" size={32} color={pet.color} />
            )}
            <Pressable onPress={() => openAttachment(a)} style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontWeight: '600' }}>
                {a.name}
              </Text>
              <Muted style={{ fontSize: 12 }}>Tap to open</Muted>
            </Pressable>
            <IconButton
              icon="close-circle"
              color={theme.muted}
              onPress={() => {
                // Only delete the file if it was never saved on this record.
                if (!existing?.attachments.some((x) => x.fileId === a.fileId)) discardFile(a.fileId);
                setAttachments((cur) => cur.filter((_, j) => j !== i));
              }}
            />
          </Card>
        ))}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Scan page" icon="scan" small variant="secondary" color={pet.color} onPress={() => addFiles('scan')} style={{ flex: 1 }} />
          <Button title="Add file" icon="attach" small variant="secondary" color={pet.color} onPress={() => addFiles('file')} style={{ flex: 1 }} />
        </View>
      </View>

      <Button title="Save" icon="checkmark" color={pet.color} onPress={save} />
      {existing && (
        <Button
          title="Delete record"
          variant="ghost"
          icon="trash-outline"
          onPress={() =>
            Alert.alert('Delete record?', 'This also deletes its attached files from PawHub.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  remove('records', existing.id);
                  existing.attachments.forEach((a) => discardFile(a.fileId));
                  onClose();
                },
              },
            ])
          }
        />
      )}
      {!existing && category === 'vet' && <Muted style={{ fontSize: 12 }}>{`Tip: set "Next due" for boosters or follow-ups and they'll appear under "Due soon" on the Overview tab.`}</Muted>}
    </Sheet>
  );
}

// ---------- Appointments ----------

function Appointments({ pet, appointments, onOpen, onRecordVisit }: { pet: Pet; appointments: Appointment[]; onOpen: (a: Appointment | 'new') => void; onRecordVisit: (a: Appointment) => void }) {
  const now = new Date().toISOString();
  const upcoming = appointments.filter((a) => a.start >= now);
  const past = appointments.filter((a) => a.start < now).reverse();

  const row = (a: Appointment, isPast: boolean) => (
    <Card key={a.id} onPress={() => onOpen(a)} style={{ gap: 6 }}>
      <View style={s.rowBetween}>
        <Text style={{ fontWeight: '700', color: theme.text, flex: 1 }}>{a.title}</Text>
        {isOnPhoneCalendar(a.id) && <Ionicons name="sync" size={16} color={theme.good} />}
      </View>
      <Muted>{fmtDateTime(a.start)}</Muted>
      {a.location ? <Muted style={{ fontSize: 13 }}>{a.location}</Muted> : null}
      {isPast && <Button title="Save visit to records" icon="document-attach" small variant="secondary" color={pet.color} onPress={() => onRecordVisit(a)} />}
    </Card>
  );

  return (
    <>
      <Button title="New appointment" icon="add" color={pet.color} onPress={() => onOpen('new')} />
      {appointments.length === 0 && <Empty icon="calendar-outline" title="No appointments" body={CALENDAR_SYNC ? "Add vet visits, grooming and more. They sync to your phone's calendar with reminders." : 'Add vet visits, grooming and more.'} />}
      {upcoming.length > 0 && <H2>Upcoming</H2>}
      {upcoming.map((a) => row(a, false))}
      {past.length > 0 && <H2>Past</H2>}
      {past.map((a) => row(a, true))}
    </>
  );
}

function AppointmentForm({ pet, initial, onClose }: { pet: Pet; initial?: Appointment; onClose: () => void }) {
  const { upsert, remove } = useStore();
  const start0 = initial ? new Date(initial.start) : null;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(start0 ? toYmd(start0) : '');
  const [time, setTime] = useState(start0 ? `${String(start0.getHours()).padStart(2, '0')}:${String(start0.getMinutes()).padStart(2, '0')}` : '09:00');
  const [duration, setDuration] = useState(String(initial?.durationMinutes ?? 60));
  const [location, setLocation] = useState(initial?.location ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [sync, setSync] = useState(CALENDAR_SYNC && (initial ? isOnPhoneCalendar(initial.id) : true));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) return Alert.alert('What is the appointment for?');
    const d = parseYmd(date);
    const tm = time.match(/^(\d{1,2}):(\d{2})$/);
    if (!d) return Alert.alert('Check the date', dateHint());
    if (!tm || +tm[1] > 23 || +tm[2] > 59) return Alert.alert('Check the time', 'Use 24-hour HH:MM, e.g. 14:30.');
    d.setHours(+tm[1], +tm[2], 0, 0);

    const appt: Appointment = {
      updatedAt: nowIso(),
      id: initial?.id ?? uid(),
      petId: pet.id,
      title: title.trim(),
      start: d.toISOString(),
      durationMinutes: Math.max(5, Number(duration) || 60),
      location: location.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    setBusy(true);
    try {
      if (CALENDAR_SYNC && sync) {
        await syncAppointment(appt, pet);
      } else if (isOnPhoneCalendar(appt.id)) {
        await unsyncAppointment(appt.id);
      }
    } catch (e) {
      Alert.alert('Calendar sync failed', String(e));
    } finally {
      setBusy(false);
    }
    upsert('appointments', appt);
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={initial ? 'Appointment' : 'New appointment'}>
      <Chips options={APPT_TYPES} value={APPT_TYPES.includes(title) ? title : undefined} onChange={setTitle} color={pet.color} labels={Object.fromEntries(APPT_TYPES.map((t) => [t, t]))} />
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Annual checkup" />
      <DateField label="Date" value={date} onChange={setDate} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Time (24h)" value={time} onChangeText={setTime} placeholder="09:00" keyboardType="numbers-and-punctuation" maxLength={5} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Minutes" value={duration} onChangeText={setDuration} keyboardType="number-pad" />
        </View>
      </View>
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="Clinic name or address" />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Bring stool sample, fasting from 8pm…" />
      {CALENDAR_SYNC && (
        <Card style={s.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: theme.text }}>Add to phone calendar</Text>
            <Muted style={{ fontSize: 12 }}>With reminders a day and an hour before</Muted>
          </View>
          <Switch value={sync} onValueChange={setSync} trackColor={{ true: pet.color }} />
        </Card>
      )}
      <Button title={busy ? 'Saving…' : 'Save'} icon="checkmark" color={pet.color} onPress={save} disabled={busy} />
      {initial && (
        <Button
          title="Delete appointment"
          variant="ghost"
          icon="trash-outline"
          onPress={() =>
            Alert.alert('Delete appointment?', isOnPhoneCalendar(initial.id) ? 'It will also be removed from your calendar.' : undefined, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  await unsyncAppointment(initial.id);
                  remove('appointments', initial.id);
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
