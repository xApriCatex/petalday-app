// First run: what it is, shown with a real picture partly coloured. No account.
import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';

import { attempt } from '@/components/attempt';
import { Painting } from '@/components/painting';
import { Body, Button, Muted, Screen, Title } from '@/components/ui';
import { FREE_PIECES } from '@/lib/model';
import { setSetting } from '@/lib/store';
import { say } from '@/lib/words';

const SAMPLE: ReadonlySet<number> = new Set(Array.from({ length: 150 }, (_, i) => i));

export default function Welcome() {
  const { width, height } = useWindowDimensions();
  const go = (next: '/' | '/pictures') => {
    if (!attempt(() => setSetting('onboarded', true))) return;
    router.replace('/');
    if (next !== '/') router.push(next);
  };
  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <Painting id="trellis" done={SAMPLE} width={Math.round(Math.min(width - 90, height * (height < 720 ? 0.28 : 0.36), 330))} label={say('A William Morris wallpaper of birds and roses, partly coloured')} />
      <Title>One small piece a day. One finished picture a year.</Title>
      <Body>Each day you colour one leaf, petal or feather of a real museum design. After 365 of them you have a picture worth printing.</Body>
      <Body>Miss a day and its piece waits for you. There is no streak to lose.</Body>
      <View style={{ gap: 10 }}>
        <Button label="Start with Trellis" big onPress={() => go('/')} />
        <Button label="Choose another picture" kind="quiet" onPress={() => go('/pictures')} />
      </View>
      <Muted>Your first {FREE_PIECES} pieces are free. After that, one payment opens all the pictures. No account, no adverts.</Muted>
    </Screen>
  );
}
