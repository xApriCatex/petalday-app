// Settings: backup (free both ways), Pro, privacy.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useRef } from 'react';

import { attempt } from '@/components/attempt';
import { confirm, notify } from '@/components/confirm';
import { Body, Group, H2, Muted, Row, Screen } from '@/components/ui';
import { backupName, makeBackup, readBackup } from '@/lib/backup';
import { today } from '@/lib/dates';
import { usePro } from '@/lib/pro';
import { pickText, shareText } from '@/lib/share';
import { getData, leftOut, READ_FAILED, replaceYear, retryRead, setFlash, yearUnreadable } from '@/lib/store';
import { AppError, errorWords } from '@/lib/error-words';

const pieces = (n: number) => `${n} coloured ${n === 1 ? 'piece' : 'pieces'}`;

export default function Settings() {
  const { pro } = usePro();
  const saving = useRef(0), asked = useRef(0); // the number of the save that is running (0: none); only it may end itself
  const save = async () => {
    if (saving.current) return;
    const mine = saving.current = ++asked.current;
    const free = () => { if (saving.current === mine) saving.current = 0; };
    try { await saveOnce(free); } finally { free(); }
  };
  const saveOnce = async (free: () => void) => {
    // A year that couldn't be read is never saved as a backup: it would be an empty file that later restores over the real one.
    if (yearUnreadable() && !retryRead()) { notify("Couldn't save the backup", READ_FAILED); return; }
    try {
      const lost = leftOut();
      if (lost && !(await confirm('Save without them?', `${lost === 1 ? 'One saved item' : `${lost} saved items`} couldn't be read when Petalday opened, so ${lost === 1 ? 'it' : 'they'} won't be in this backup.`, 'Save the rest'))) return;
      const d = getData();
      const text = makeBackup(d);
      // Read back as Restore would, so a backup that couldn't be restored is never handed over.
      if (readBackup(text).pieces !== Object.keys(d.pieces).length) throw new AppError('The backup came out incomplete. Try again.');
      await shareText(text, backupName(today()), 'application/json', undefined, undefined, free); // the sheet is up: one that never answers cannot lock this
    }
    catch (e) { notify("Couldn't save the backup", errorWords(e)); }
  };
  const restore = async () => {
    try {
      const text = await pickText();
      if (text === null) return;
      const r = readBackup(text);
      const ok = await confirm('Replace your pictures?',
        `The backup has ${pieces(r.pieces)}. It replaces everything here now (${pieces(Object.keys(getData().pieces).length)}).${r.ahead ? " Some of its days are later than this phone's date. If the date is right, Petalday can move them back afterwards." : ''}`, 'Restore');
      if (ok && attempt(() => replaceYear(r.next), "Couldn't restore")) setFlash(`Restored ${pieces(r.pieces)}.`);
    } catch (e) { notify("Couldn't restore", errorWords(e)); }
  };
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <H2>Backup</H2>
      <Group>
        <Row label="Save a backup" onPress={() => { void save(); }} hint="A small file with every piece and day" />
        <Row label="Restore from a backup" onPress={() => { void restore(); }} hint="Replaces what is on this phone with what is in the file" />
      </Group>
      <Muted>Keep a backup in Files or iCloud Drive for a new phone. Backup and restore are free.</Muted>
      <Group>
        <Row label="Petalday Pro" value={pro ? 'On ›' : '›'} onPress={() => router.push('/pro')} />
        <Row label="Privacy policy" onPress={() => router.push('/privacy')} />
      </Group>
      <Body>Petalday has no account, no adverts and no tracking. Your pictures are kept on this phone and in its own backup.</Body>
      <Muted>Version {Constants.expoConfig?.version ?? '1.0'}</Muted>
    </Screen>
  );
}
