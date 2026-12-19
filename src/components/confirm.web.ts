import { say } from '@/lib/words';

export function confirm(title: string, message: string, _ok: string): Promise<boolean> {
  return Promise.resolve(window.confirm(say(`${title}\n\n${message}`)));
}

export function notify(title: string, message: string) {
  window.alert(say(`${title}\n\n${message}`));
}
