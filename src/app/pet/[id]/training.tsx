import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { usePetId } from '../../../components/pet';
import { Bar, Button, Card, Chips, DateField, Empty, Field, H2, IconButton, Input, Muted, Pill, s, Screen, Segmented, Sheet, Stars, Text, theme } from '../../../components/ui';
import { dateHint, fmtDate, isValidYmd, nowIso, todayYmd, uid } from '../../../lib/util';
import { usePetData, useStore } from '../../../store/store';
import { Goal, GoalStatus, Pet, TrainingSession } from '../../../store/types';

type Tab = 'goals' | 'log' | 'rewards';

const STATUS_COLOR: Record<GoalStatus, string> = { active: theme.primary, achieved: theme.good, paused: theme.muted };
const DEFAULT_REWARDS = ['Treat', 'Kibble', 'Chicken', 'Cheese', 'Praise', 'Toy', 'Play', 'Pets'];

export default function Training() {
  const id = usePetId();
  const { pet, goals, sessions } = usePetData(id);
  const [tab, setTab] = useState<Tab>('goals');
  const [goalSheet, setGoalSheet] = useState<Goal | 'new' | null>(null);
  const [logSheet, setLogSheet] = useState<TrainingSession | 'new' | null>(null);
  if (!pet) return null;

  return (
    <Screen>
      <Segmented
        color={pet.color}
        value={tab}
        onChange={setTab}
        options={[
          { key: 'goals', label: 'Goals' },
          { key: 'log', label: 'Sessions' },
          { key: 'rewards', label: 'Rewards' },
        ]}
      />
      {tab === 'goals' && <GoalsList pet={pet} goals={goals} sessions={sessions} onAdd={() => setGoalSheet('new')} onEdit={setGoalSheet} />}
      {tab === 'log' && <SessionLog pet={pet} goals={goals} sessions={sessions} onAdd={() => setLogSheet('new')} onEdit={setLogSheet} />}
      {tab === 'rewards' && <RewardInsights pet={pet} goals={goals} sessions={sessions} onLog={() => setLogSheet('new')} />}

      {goalSheet && <GoalForm pet={pet} initial={goalSheet === 'new' ? undefined : goalSheet} onClose={() => setGoalSheet(null)} />}
      {logSheet && (
        <SessionForm pet={pet} goals={goals} sessions={sessions} initial={logSheet === 'new' ? undefined : logSheet} onClose={() => setLogSheet(null)} />
      )}
    </Screen>
  );
}

// ---------- Goals ----------

function GoalsList({ pet, goals, sessions, onAdd, onEdit }: { pet: Pet; goals: Goal[]; sessions: TrainingSession[]; onAdd: () => void; onEdit: (g: Goal) => void }) {
  const { upsert } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [newMilestone, setNewMilestone] = useState('');
  const order: GoalStatus[] = ['active', 'paused', 'achieved'];
  const sorted = [...goals].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.createdAt.localeCompare(a.createdAt));

  const toggle = (g: Goal, mid: string) => {
    const milestones = g.milestones.map((m) => (m.id === mid ? { ...m, done: !m.done, doneAt: !m.done ? nowIso() : undefined } : m));
    const allDone = milestones.length > 0 && milestones.every((m) => m.done);
    upsert('goals', { ...g, milestones, status: allDone ? 'achieved' : g.status === 'achieved' ? 'active' : g.status });
  };
  const addMilestone = (g: Goal) => {
    if (!newMilestone.trim()) return;
    upsert('goals', { ...g, milestones: [...g.milestones, { id: uid(), title: newMilestone.trim(), done: false }], status: g.status === 'achieved' ? 'active' : g.status });
    setNewMilestone('');
  };

  return (
    <>
      <Button title="New goal" icon="add" color={pet.color} onPress={onAdd} />
      {sorted.length === 0 && <Empty icon="trophy-outline" title="No goals yet" body={`e.g. "Loose-leash walking" with milestones like "Heel for 10 steps".`} />}
      {sorted.map((g) => {
        const done = g.milestones.filter((m) => m.done).length;
        const total = g.milestones.length;
        const n = sessions.filter((x) => x.goalId === g.id).length;
        const isOpen = open === g.id;
        return (
          <Card key={g.id}>
            <Pressable onPress={() => setOpen(isOpen ? null : g.id)} style={{ gap: 6 }}>
              <View style={s.rowBetween}>
                <Text style={[s.h2, { flex: 1, fontSize: 17 }]}>{g.title}</Text>
                <Pill text={g.status} color={STATUS_COLOR[g.status]} />
              </View>
              {total > 0 && <Bar label="" value={done} max={total} color={g.status === 'achieved' ? theme.good : pet.color} right={`${done}/${total} milestones`} />}
              <Muted style={{ fontSize: 12 }}>
                {n} session{n === 1 ? '' : 's'} logged · started {fmtDate(g.createdAt)}
              </Muted>
            </Pressable>
            {isOpen && (
              <View style={{ gap: 8, marginTop: 6 }}>
                {g.description ? <Text style={{ color: theme.text }}>{g.description}</Text> : null}
                {g.milestones.map((m) => (
                  <Pressable key={m.id} onPress={() => toggle(g, m.id)} style={s.row}>
                    <Text style={{ color: m.done ? theme.good : theme.muted }}>{m.done ? '- [x]' : '- [ ]'}</Text>
                    <Text style={{ flex: 1, color: theme.text, textDecorationLine: m.done ? 'line-through' : 'none' }}>{m.title}</Text>
                    {m.doneAt && <Muted style={{ fontSize: 12 }}>{fmtDate(m.doneAt)}</Muted>}
                  </Pressable>
                ))}
                <View style={s.row}>
                  <Input value={newMilestone} onChangeText={setNewMilestone} placeholder="Add a milestone" onSubmitEditing={() => addMilestone(g)} style={{ flex: 1 }} />
                  <IconButton icon="add-circle" color={pet.color} size={30} onPress={() => addMilestone(g)} />
                </View>
                <Button title="Edit goal" icon="create-outline" variant="secondary" small color={pet.color} onPress={() => onEdit(g)} />
              </View>
            )}
          </Card>
        );
      })}
    </>
  );
}

function GoalForm({ pet, initial, onClose }: { pet: Pet; initial?: Goal; onClose: () => void }) {
  const { upsert, remove } = useStore();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [status, setStatus] = useState<GoalStatus>(initial?.status ?? 'active');
  const [milestoneText, setMilestoneText] = useState('');

  const save = () => {
    if (!title.trim()) return Alert.alert('Give the goal a title');
    const added = milestoneText
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((t) => ({ id: uid(), title: t, done: false }));
    upsert('goals', {
      id: initial?.id ?? uid(),
      petId: pet.id,
      title: title.trim(),
      description: description.trim() || undefined,
      status,
      milestones: [...(initial?.milestones ?? []), ...added],
      createdAt: initial?.createdAt ?? nowIso(),
    });
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={initial ? 'Edit goal' : 'New goal'}>
      <Field label="Goal" value={title} onChangeText={setTitle} placeholder="e.g. Reliable recall" />
      <Field label="Description" value={description} onChangeText={setDescription} multiline placeholder="What does success look like?" />
      <Field
        label={initial ? 'Add milestones' : 'Milestones'}
        value={milestoneText}
        onChangeText={setMilestoneText}
        multiline
        placeholder={'One per line, e.g.\nComes when called indoors\nComes when called in the yard\nComes when called at the park'}
      />
      {initial && (
        <View style={{ gap: 6 }}>
          <Text style={s.label}>status:</Text>
          <Chips options={['active', 'paused', 'achieved'] as const} value={status} onChange={setStatus} color={pet.color} />
        </View>
      )}
      <Button title="Save" icon="checkmark" color={pet.color} onPress={save} />
      {initial && (
        <Button
          title="Delete goal"
          variant="ghost"
          icon="trash-outline"
          onPress={() =>
            Alert.alert('Delete goal?', 'Logged sessions are kept.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  remove('goals', initial.id);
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

// ---------- Session log ----------

function SessionLog({ pet, goals, sessions, onAdd, onEdit }: { pet: Pet; goals: Goal[]; sessions: TrainingSession[]; onAdd: () => void; onEdit: (x: TrainingSession) => void }) {
  return (
    <>
      <Button title="Log a session" icon="add" color={pet.color} onPress={onAdd} />
      {sessions.length === 0 && <Empty icon="stopwatch-outline" title="No sessions logged" body="Log each session with the reward you used and how it went. PawHub will show which rewards work best." />}
      {sessions.map((x) => {
        const goal = goals.find((g) => g.id === x.goalId);
        return (
          <Card key={x.id} onPress={() => onEdit(x)}>
            <View style={s.rowBetween}>
              <Text style={{ fontWeight: '700', color: theme.text, flex: 1 }}>{goal?.title ?? 'General training'}</Text>
              <Muted style={{ fontSize: 12 }}>{fmtDate(x.date)}</Muted>
            </View>
            <View style={s.rowBetween}>
              <Pill text={`Reward: ${x.reward}`} color={pet.color} />
              <Stars value={x.rating} size={16} />
            </View>
            {(x.minutes || x.notes) && (
              <Muted>
                {[x.minutes ? `${x.minutes} min` : null, x.notes].filter(Boolean).join(' · ')}
              </Muted>
            )}
          </Card>
        );
      })}
    </>
  );
}

function SessionForm({ pet, goals, sessions, initial, onClose }: { pet: Pet; goals: Goal[]; sessions: TrainingSession[]; initial?: TrainingSession; onClose: () => void }) {
  const { upsert, remove } = useStore();
  const [goalId, setGoalId] = useState<string>(initial?.goalId ?? 'none');
  const [reward, setReward] = useState(initial?.reward ?? '');
  const [rating, setRating] = useState<TrainingSession['rating']>(initial?.rating ?? 3);
  const [minutes, setMinutes] = useState(initial?.minutes ? String(initial.minutes) : '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [date, setDate] = useState(initial?.date ?? todayYmd());

  const rewardOptions = useMemo(() => {
    const used = sessions.map((x) => x.reward);
    return Array.from(new Set([...used, ...DEFAULT_REWARDS])).slice(0, 12);
  }, [sessions]);
  const activeGoals = goals.filter((g) => g.status !== 'achieved' || g.id === initial?.goalId);

  const save = () => {
    if (!reward.trim()) return Alert.alert('Which reward did you use?');
    if (!isValidYmd(date)) return Alert.alert('Check the date', dateHint());
    upsert('sessions', {
      id: initial?.id ?? uid(),
      petId: pet.id,
      goalId: goalId === 'none' ? undefined : goalId,
      date,
      reward: reward.trim(),
      rating,
      minutes: minutes ? Number(minutes) || undefined : undefined,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={initial ? 'Edit session' : 'Log session'}>
      <View style={{ gap: 6 }}>
        <Text style={s.label}>working_on:</Text>
        <Chips
          options={['none', ...activeGoals.map((g) => g.id)]}
          labels={Object.fromEntries([['none', 'General'], ...activeGoals.map((g) => [g.id, g.title])])}
          value={goalId}
          onChange={setGoalId}
          color={pet.color}
        />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={s.label}>reward_used:</Text>
        <Chips options={rewardOptions} value={rewardOptions.includes(reward) ? reward : undefined} onChange={setReward} color={pet.color} labels={Object.fromEntries(rewardOptions.map((r) => [r, r]))} />
        <Input value={reward} onChangeText={setReward} placeholder="…or type a reward" />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={s.label}>result:</Text>
        <Stars value={rating} onChange={setRating} size={34} />
        <Muted style={{ fontSize: 12 }}>1 = ignored it, 5 = nailed it</Muted>
      </View>
      <DateField label="Date" value={date} onChange={setDate} />
      <Field label="Minutes" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" placeholder="optional" />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Distractions, mood, what clicked…" />
      <Button title="Save" icon="checkmark" color={pet.color} onPress={save} />
      {initial && (
        <Button
          title="Delete session"
          variant="ghost"
          icon="trash-outline"
          onPress={() => {
            remove('sessions', initial.id);
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

// ---------- Reward insights ----------

function RewardInsights({ pet, goals, sessions, onLog }: { pet: Pet; goals: Goal[]; sessions: TrainingSession[]; onLog: () => void }) {
  const [goalFilter, setGoalFilter] = useState('all');
  const filtered = goalFilter === 'all' ? sessions : sessions.filter((x) => (x.goalId ?? 'none') === goalFilter);

  const stats = useMemo(() => {
    const by = new Map<string, { n: number; sum: number; last: string }>();
    filtered.forEach((x) => {
      const key = x.reward.trim();
      const cur = by.get(key) ?? { n: 0, sum: 0, last: x.date };
      by.set(key, { n: cur.n + 1, sum: cur.sum + x.rating, last: x.date > cur.last ? x.date : cur.last });
    });
    return [...by.entries()].map(([reward, v]) => ({ reward, n: v.n, avg: v.sum / v.n, last: v.last })).sort((a, b) => b.avg - a.avg || b.n - a.n);
  }, [filtered]);

  if (sessions.length === 0)
    return <Empty icon="analytics-outline" title="No data yet" body="Log a few training sessions and this tab will rank your rewards by how well they work." action={<Button title="Log a session" color={pet.color} onPress={onLog} />} />;

  const verdict = (avg: number, n: number) =>
    n < 3 ? { text: 'Needs more data', color: theme.muted } : avg >= 4 ? { text: 'Working well', color: theme.good } : avg >= 3 ? { text: 'Mixed', color: theme.warn } : { text: 'Not working', color: theme.danger };

  const goalsWithSessions = goals.filter((g) => sessions.some((x) => x.goalId === g.id));
  const best = stats.find((x) => x.n >= 3);

  return (
    <>
      {goalsWithSessions.length > 0 && (
        <Chips
          options={['all', ...goalsWithSessions.map((g) => g.id)]}
          labels={Object.fromEntries([['all', 'All goals'], ...goalsWithSessions.map((g) => [g.id, g.title])])}
          value={goalFilter}
          onChange={setGoalFilter}
          color={pet.color}
        />
      )}
      {best && (
        <Card style={{ backgroundColor: theme.good + '14', borderColor: theme.good + '55' }}>
          <Text style={{ color: theme.good, fontWeight: '800' }}>Top reward: {best.reward}</Text>
          <Muted>
            Averages {best.avg.toFixed(1)}★ across {best.n} sessions.
          </Muted>
        </Card>
      )}
      <Card style={{ gap: 14 }}>
        <H2>Rewards ranked by success</H2>
        {stats.map((x) => {
          const v = verdict(x.avg, x.n);
          return (
            <View key={x.reward} style={{ gap: 4 }}>
              <Bar label={x.reward} value={x.avg} max={5} color={v.color} right={`${x.avg.toFixed(1)}★ · ${x.n}×`} />
              <Text style={{ color: v.color, fontSize: 12, fontWeight: '600' }}>
                {v.text} · last used {fmtDate(x.last)}
              </Text>
            </View>
          );
        })}
        <Muted style={{ fontSize: 12 }}>Ratings need at least 3 sessions per reward before PawHub calls it working or not.</Muted>
      </Card>
    </>
  );
}
