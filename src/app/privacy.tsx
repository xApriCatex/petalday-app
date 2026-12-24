// The privacy policy, inside the app, so it can be read without a connection.
import { Body, H2, Muted, Screen } from '@/components/ui';

export default function Privacy() {
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <H2>Petalday collects no data</H2>
      <Body>Petalday has no account, no sign-in, no ads and no analytics. The people who make it never see what you colour.</Body>

      <H2>Where your pictures are kept</H2>
      <Body>The day you started each picture, the day you coloured each piece and your settings (the time of the daily reminder too) are saved in Petalday&apos;s own storage on this phone. If your phone makes its own backup (for example iCloud Backup), that backup includes them, under your Apple account&apos;s privacy terms.</Body>

      <H2>When anything leaves the phone</H2>
      <Body>What you colour leaves only when you choose it: a picture you share or print, and a backup file you save. The one thing the app does by itself is ask Apple&apos;s store about your purchase, described below; nothing about your pictures goes with that. Shared files go wherever you pick in the share sheet. Petalday makes a temporary copy for the share sheet and deletes it when sharing ends, or at the next start if the app was closed first. A backup holds the day you started each picture, the day you coloured each piece, which picture you chose, whether you have seen the welcome page, and when the backup was saved.</Body>

      <H2>Links to the museum</H2>
      <Body>The button to see an original opens the museum&apos;s own web page in your browser, where the museum&apos;s privacy policy applies.</Body>

      <H2>Buying Pro</H2>
      <Body>Petalday Pro is bought through Apple. Apple handles the payment; Petalday only learns whether this Apple account owns Pro, and remembers that in the phone&apos;s keychain and in a small file in its own storage, so Pro works offline. To check, the app asks Apple&apos;s store whether this account owns Pro, and for its price, when it starts, when you come back to it and when you open the Petalday Pro page.</Body>

      <H2>Ratings</H2>
      <Body>From your second piece on, Petalday may now and then ask Apple to show its standard rating prompt after you have coloured a piece, and keeps a note on this phone that it asked. Apple handles any rating you give; Petalday learns nothing about it.</Body>

      <H2>Permissions</H2>
      <Body>Petalday asks for one permission, and only if you turn on the daily reminder: to show notifications. The reminder is set on this phone, by the phone; nothing about it is sent to us or to any server. Turn it off in Petalday&apos;s Settings or in your iPhone&apos;s Settings. Petalday asks for no location and no photos. Restoring uses the phone&apos;s own file picker, which shows Petalday only the file you choose.</Body>

      <H2>Deleting your data</H2>
      <Body>Deleting the app removes your pictures and settings from this phone, except a small note in the phone&apos;s keychain saying whether this phone has Pro, which can stay until the phone is reset. Files you shared elsewhere, and your phone&apos;s own backups, are not touched.</Body>

      <Muted>Last updated 24 December 2026.</Muted>
    </Screen>
  );
}
