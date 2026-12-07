// "Export my data": one JSON file with every record and, on the phone, every
// photo and document stored on it (base64), handed to the share sheet so it
// can be saved to a cloud drive or emailed.
//
// Format (formatVersion 1):
//   { format: 'pawhub-export', formatVersion, app: { version, build, variant },
//     exportedAt, data: { pets: [...], photos: [...], ... },
//     files: { <fileId>: { name, mime, petId, base64 } | { name, mime, petId, missing: true } } }
// Deleted records (tombstones) are left out. A file is "missing" when only the
// home server has it (not cached on this phone).
//
// Files are streamed one at a time into the output, so big albums don't have
// to fit in memory at once.
import { File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { AppState, COLLECTIONS } from '../store/types';
import { APP_BUILD, APP_VERSION, IS_BETA_BUILD } from './appInfo';
import { fileEntries } from './files';
import { todayYmd } from './util';

export const EXPORT_FORMAT = 'pawhub-export';
export const EXPORT_FORMAT_VERSION = 1;

export interface ExportResult {
  records: number;
  files: number;
  missing: number;
}

function header(state: AppState): { head: string; records: number } {
  const data: Record<string, unknown[]> = {};
  let records = 0;
  for (const c of COLLECTIONS) {
    data[c] = state[c].filter((x) => !x.deleted);
    records += data[c].length;
  }
  const meta = {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    app: { version: APP_VERSION, build: APP_BUILD, variant: IS_BETA_BUILD ? 'beta' : 'personal' },
    exportedAt: new Date().toISOString(),
    data,
  };
  // Drop the closing brace; files are appended after it.
  return { head: JSON.stringify(meta).slice(0, -1), records };
}

/** Files referenced by live records, so deleted pets' photos aren't exported. */
function referencedFileIds(state: AppState): Set<string> {
  const ids = new Set<string>();
  state.photos.forEach((p) => !p.deleted && ids.add(p.fileId));
  state.records.forEach((r) => !r.deleted && r.attachments?.forEach((a) => ids.add(a.fileId)));
  state.pets.forEach((p) => !p.deleted && p.avatarFileId && ids.add(p.avatarFileId));
  return ids;
}

export async function exportData(state: AppState): Promise<ExportResult> {
  const { head, records } = header(state);
  const name = `pawhub-export-${todayYmd()}.json`;
  const used = referencedFileIds(state);
  const entries = Object.entries(fileEntries()).filter(([id]) => used.has(id));

  if (Platform.OS === 'web') {
    // Browser preview: records only (files live in the browser's storage).
    const files: Record<string, unknown> = {};
    entries.forEach(([id, e]) => (files[id] = { name: e.name, mime: e.mime, petId: e.petId, missing: true }));
    const blob = new Blob([`${head},"files":${JSON.stringify(files)}}`], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    return { records, files: 0, missing: entries.length };
  }

  const out = new File(Paths.cache, name);
  if (out.exists) out.delete();
  out.create();
  const handle = out.open(FileMode.WriteOnly);
  const enc = new TextEncoder();
  const write = (s: string) => handle.writeBytesSync(enc.encode(s));
  let files = 0;
  let missing = 0;
  try {
    write(`${head},"files":{`);
    let first = true;
    for (const [id, e] of entries) {
      const meta = { name: e.name, mime: e.mime, petId: e.petId };
      const src = e.localUri ? new File(e.localUri) : null;
      write(`${first ? '' : ','}${JSON.stringify(id)}:`);
      first = false;
      if (src?.exists) {
        const b64 = await src.base64();
        write(`${JSON.stringify(meta).slice(0, -1)},"base64":"`);
        write(b64);
        write('"}');
        files++;
      } else {
        write(JSON.stringify({ ...meta, missing: true }));
        missing++;
      }
    }
    write('}}');
  } finally {
    handle.close();
  }

  await Sharing.shareAsync(out.uri, { mimeType: 'application/json', dialogTitle: 'save your pawhub data' });
  return { records, files, missing };
}
