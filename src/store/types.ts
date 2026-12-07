// Core data model. Every record hangs off a Pet via `petId`, so new feature
// areas can be added later by adding another collection here; the home server
// stores records opaquely, so no server change is needed for new collections.
//
// Files (photos, scans, PDFs) are referenced by `fileId`. The original bytes
// live on the home server; the phone keeps a local cache (see lib/files.ts).

export type ID = string;

/** Fields every synced record carries. Managed by the store, not by screens. */
export interface Synced {
  id: ID;
  updatedAt: string; // ISO; last-write-wins key
  deleted?: boolean; // tombstone so deletes reach the server
}

export type Species = 'dog' | 'cat' | 'bird' | 'rabbit' | 'reptile' | 'fish' | 'other';

export interface Pet extends Synced {
  petId: ID; // equals id; lets every collection be filtered the same way
  name: string;
  species: Species;
  breed?: string;
  birthday?: string; // stored ISO YYYY-MM-DD; shown as MM-DD-YYYY
  gotchaDay?: string; // adoption / "gotcha" day, same storage format
  dateKind?: 'birthday' | 'gotcha'; // which date the profile leads with (default birthday)
  sex?: 'male' | 'female' | 'unknown';
  weight?: string;
  microchip?: string;
  notes?: string;
  avatarFileId?: ID;
  color: string;
  createdAt: string;
}

export interface Photo extends Synced {
  petId: ID;
  fileId: ID;
  caption?: string;
  takenAt: string;
  favorite?: boolean;
}

// ---- Training ----

export interface Milestone {
  id: ID;
  title: string;
  done: boolean;
  doneAt?: string;
}

export type GoalStatus = 'active' | 'achieved' | 'paused';

export interface Goal extends Synced {
  petId: ID;
  title: string;
  description?: string;
  status: GoalStatus;
  milestones: Milestone[];
  createdAt: string;
}

/** One training session, logged so we can see which rewards actually work. */
export interface TrainingSession extends Synced {
  petId: ID;
  goalId?: ID;
  date: string;
  reward: string;
  rating: 1 | 2 | 3 | 4 | 5;
  minutes?: number;
  notes?: string;
}

// ---- Toys ----

export type ToyType = 'chew' | 'plush' | 'ball' | 'rope' | 'puzzle' | 'tug' | 'squeaky' | 'interactive' | 'other';

export type RetireReason = 'destroyed' | 'worn out' | 'lost' | 'lost interest' | 'unsafe' | 'other';

export interface Toy extends Synced {
  petId: ID;
  name: string;
  type: ToyType;
  brand?: string;
  cost?: number;
  photoFileId?: ID;
  acquiredAt: string;
  retiredAt?: string;
  retireReason?: RetireReason;
  plays: string[];
  notes?: string;
}

// ---- Records (the serious stuff) ----

export type RecordCategory = 'vet' | 'vaccination' | 'medication' | 'adoption' | 'insurance' | 'license' | 'other';

export interface Attachment {
  fileId: ID;
  name: string;
  mimeType?: string;
}

export interface PetRecord extends Synced {
  petId: ID;
  category: RecordCategory;
  title: string;
  date: string;
  provider?: string;
  expiresAt?: string;
  notes?: string;
  attachments: Attachment[];
  source?: 'manual' | 'scan' | 'file' | 'email';
}

export interface Appointment extends Synced {
  petId: ID;
  title: string;
  start: string;
  durationMinutes: number;
  location?: string;
  notes?: string;
  // The matching phone-calendar event id is device-local (lib/calendar.ts), not synced.
}

export interface AppState {
  pets: Pet[];
  photos: Photo[];
  goals: Goal[];
  sessions: TrainingSession[];
  toys: Toy[];
  records: PetRecord[];
  appointments: Appointment[];
}

export type Collection = keyof AppState;
export type RecordOf<C extends Collection> = AppState[C][number];
/** What screens pass to `upsert`: the store fills in updatedAt. */
export type Draft<C extends Collection> = Omit<RecordOf<C>, 'updatedAt' | 'deleted'>;

export const COLLECTIONS: Collection[] = ['pets', 'photos', 'goals', 'sessions', 'toys', 'records', 'appointments'];

export const emptyState: AppState = {
  pets: [],
  photos: [],
  goals: [],
  sessions: [],
  toys: [],
  records: [],
  appointments: [],
};
