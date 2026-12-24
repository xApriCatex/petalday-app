import { Alert } from 'react-native';

import { dropRating } from '@/lib/rate';
import { say } from '@/lib/words';

/** Asks before something that can't be undone. Resolves true if the user agrees. */
export function confirm(title: string, message: string, ok: string): Promise<boolean> {
  dropRating(); // a question or a failure on the screen is never followed by a request for stars
  return new Promise(resolve =>
    Alert.alert(say(title), say(message), [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

export function notify(title: string, message: string) {
  dropRating();
  Alert.alert(say(title), say(message));
}
