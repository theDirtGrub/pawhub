// File handling: the home server holds every original; the phone keeps a local
// copy only while it is needed (until uploaded, or per the storage prefs).
//
// Each file has a client-generated fileId. A device-local index maps
// fileId -> local copy + upload status. Screens never touch paths directly:
// they render with useFileSource(fileId) and open with openFile().
import { Directory, File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import Storage from 'expo-sqlite/kv-store';
import * as Sharing from 'expo-sharing';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { Alert } from './alert';
import { Attachment, ID } from '../store/types';
import { authHeaders, fileUrl, getServerConfig, onServerConfigChange } from './api';
import { formatDate } from './dates';
import { todayYmd, uid } from './util';

const INDEX_KEY = 'pawhub-files';
const PREFS_KEY = 'pawhub-storage-prefs';

export interface FileEntry {
  localUri?: string;
  name: string;
  mime?: string;
  petId: ID;
  uploaded: boolean;
  createdAt: string;
}

export interface StoragePrefs {
  keepPhotoOriginals: boolean; // false: after upload, show server thumbnails and fetch full size on demand
  keepDocuments: boolean; // true: vet papers stay available offline
}

let index: Record<ID, FileEntry> = {};
let prefs: StoragePrefs = { keepPhotoOriginals: false, keepDocuments: true };
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version++;
  Storage.setItemAsync(INDEX_KEY, JSON.stringify(index)).catch(() => {});
  listeners.forEach((l) => l());
}

export function loadFileIndex() {
  try {
    index = JSON.parse(Storage.getItemSync(INDEX_KEY) ?? '{}');
    prefs = { ...prefs, ...JSON.parse(Storage.getItemSync(PREFS_KEY) ?? '{}') };
  } catch {
    index = {};
  }
  // Server URL/token changes alter where remote files load from.
  onServerConfigChange(() => {
    version++;
    listeners.forEach((l) => l());
  });
}

export const getStoragePrefs = () => prefs;
export function setStoragePrefs(p: Partial<StoragePrefs>) {
  prefs = { ...prefs, ...p };
  Storage.setItemSync(PREFS_KEY, JSON.stringify(prefs));
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
/** Re-render when the file index or server config changes. */
export const useFileIndexVersion = () => useSyncExternalStore(subscribe, () => version);

/** Every known file (for data export). */
export const fileEntries = (): Readonly<Record<ID, FileEntry>> => index;

export const pendingUploads = () =>
  Object.entries(index)
    .filter(([, e]) => !e.uploaded && e.localUri)
    .map(([fileId, e]) => ({ fileId, ...e }));

const isImage = (mime?: string) => !!mime?.startsWith('image/');

/** Called by the sync engine after a successful upload. */
export function markUploaded(fileId: ID) {
  const e = index[fileId];
  if (!e) return;
  e.uploaded = true;
  const keep = isImage(e.mime) ? prefs.keepPhotoOriginals : prefs.keepDocuments;
  if (!keep) dropLocal(fileId);
  emit();
}

function dropLocal(fileId: ID) {
  const e = index[fileId];
  if (!e?.localUri) return;
  try {
    const f = new File(e.localUri);
    if (f.exists) f.delete();
  } catch {
    /* already gone */
  }
  e.localUri = undefined;
}

/** Delete local copies of everything already safe on the server. */
export function freeUpSpace(): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  for (const [fileId, e] of Object.entries(index)) {
    if (!e.uploaded || !e.localUri) continue;
    try {
      bytes += new File(e.localUri).size ?? 0;
    } catch {
      /* ignore */
    }
    dropLocal(fileId);
    count++;
  }
  emit();
  return { count, bytes };
}

export function localUsage() {
  let bytes = 0;
  let count = 0;
  for (const e of Object.values(index)) {
    if (!e.localUri) continue;
    try {
      bytes += new File(e.localUri).size ?? 0;
      count++;
    } catch {
      /* ignore */
    }
  }
  return { bytes, count };
}

/**
 * This phone no longer needs the file (its record was deleted, or it was picked
 * and then removed before saving). Drops the local copy; if it was never
 * uploaded it is forgotten entirely. Server copies are cleaned up by the
 * server's garbage collector once no record references them.
 */
export function discardFile(fileId: ID | undefined) {
  if (!fileId || !index[fileId]) return;
  dropLocal(fileId);
  if (!index[fileId].uploaded) delete index[fileId];
  emit();
}

// ---- adding files ----

function mediaDir() {
  const dir = new Directory(Paths.document, 'media');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function extOf(name: string | undefined | null, fallback: string) {
  const m = name?.match(/\.([a-zA-Z0-9]{1,5})$/);
  return m ? m[1].toLowerCase() : fallback;
}

async function addLocalFile(petId: ID, srcUri: string, name: string, mime: string | undefined, fallbackExt: string): Promise<ID> {
  const fileId = uid();
  let localUri = srcUri;
  if (Platform.OS !== 'web') {
    const dest = new File(mediaDir(), `${fileId}.${extOf(name, fallbackExt)}`);
    await new File(srcUri).copy(dest);
    localUri = dest.uri;
  }
  index[fileId] = { localUri, name, mime, petId, uploaded: false, createdAt: new Date().toISOString() };
  emit();
  return fileId;
}

async function ensureCamera() {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) Alert.alert('Camera permission needed', 'Enable camera access for PawHub in Settings.');
  return perm.granted;
}

const assetName = (a: ImagePicker.ImagePickerAsset, prefix: string) => a.fileName ?? `${prefix}-${Date.now()}.jpg`;

export async function pickPhotos(petId: ID, multiple = true): Promise<ID[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: multiple, quality: 0.85 });
  if (res.canceled) return [];
  return Promise.all(res.assets.map((a) => addLocalFile(petId, a.uri, assetName(a, 'photo'), a.mimeType ?? 'image/jpeg', 'jpg')));
}

export async function takePhoto(petId: ID): Promise<ID | null> {
  if (!(await ensureCamera())) return null;
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
  if (res.canceled) return null;
  const a = res.assets[0];
  return addLocalFile(petId, a.uri, assetName(a, 'photo'), a.mimeType ?? 'image/jpeg', 'jpg');
}

/** "Scan" a paper document with the camera (crop enabled so edges can be trimmed). */
export async function scanDocument(petId: ID): Promise<Attachment | null> {
  if (!(await ensureCamera())) return null;
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true });
  if (res.canceled) return null;
  const name = `Scan ${formatDate(todayYmd())}.jpg`;
  const fileId = await addLocalFile(petId, res.assets[0].uri, name, 'image/jpeg', 'jpg');
  return { fileId, name, mimeType: 'image/jpeg' };
}

/** Import PDFs/images already on the phone (e.g. saved from an email). */
export async function importDocuments(petId: ID): Promise<Attachment[]> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return [];
  return Promise.all(
    res.assets.map(async (a) => ({ fileId: await addLocalFile(petId, a.uri, a.name, a.mimeType, 'pdf'), name: a.name, mimeType: a.mimeType })),
  );
}

// ---- reading files ----

export interface FileSource {
  uri: string;
  headers?: Record<string, string>;
}

/** Where to load a file from right now: local copy if we have one, else the home server. */
export function fileSource(fileId: ID | undefined, variant: 'thumb' | 'full' = 'thumb', w = 400): FileSource | null {
  if (!fileId) return null;
  const local = index[fileId]?.localUri;
  if (local) return { uri: local };
  const url = fileUrl(fileId, variant, w);
  return url ? { uri: url, headers: authHeaders() } : null;
}

export function useFileSource(fileId: ID | undefined, variant: 'thumb' | 'full' = 'thumb', w = 400) {
  useFileIndexVersion();
  return fileSource(fileId, variant, w);
}

/** Open a document/photo in another app (PDF viewer, gallery, share sheet). */
export async function openFile(fileId: ID, name: string, mimeType?: string) {
  let local = index[fileId]?.localUri;
  if (!local) {
    const url = fileUrl(fileId);
    if (!url || !getServerConfig()) return Alert.alert('File not on this phone', 'Connect to your PawHub server to download it.');
    try {
      const dir = new Directory(Paths.cache, 'downloads');
      dir.create({ intermediates: true, idempotent: true });
      const dest = new File(dir, `${fileId}.${extOf(name, 'bin')}`);
      if (!dest.exists) await File.downloadFileAsync(url, dest, { headers: authHeaders(), idempotent: true });
      local = dest.uri;
    } catch {
      return Alert.alert("Couldn't download", "Check that you can reach your PawHub server.");
    }
  }
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(local, { mimeType, dialogTitle: name.toLowerCase() });
  else Alert.alert('Cannot open files on this device');
}
