// Where things live on the phone: the database (and the Pro cache) go in Library/Application Support: backed up with
// the phone, never purged by iOS, and not shown in the Files app.
import { Directory, Paths } from 'expo-file-system';

export const support = (): Directory => new Directory(Paths.document.parentDirectory, 'Library', 'Application Support');

/** A file:// address with its trailing slash removed (expo-sqlite takes either a path or a file:// address). */
export const dirUri = (d: Directory) => d.uri.replace(/\/+$/, '');
