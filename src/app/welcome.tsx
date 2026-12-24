// First run: what it is, shown with a real picture partly coloured. No account.
import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { attempt } from '@/components/attempt';
import { Painting } from '@/components/painting';
import { Body, Button, Muted, Screen, Title, useBigText } from '@/components/ui';
import { FREE_PIECES } from '@/lib/model';
import { setSetting } from '@/lib/store';
import { say } from '@/lib/words';
import { S } from '@/theme';

const SAMPLE: ReadonlySet<number> = new Set(Array.from({ length: 150 }, (_, i) => i));

export default function Welcome() {
  const { width, height } = useWindowDimensions();
  const bigText = useBigText();
  // Straight to the first piece, with Today underneath for the way back.
  const go = (next: '/colour' | '/pictures') => {
    if (!attempt(() => setSetting('onboarded', true))) return;
    router.replace('/');
    router.push(next);
  };
  const other = <Button label="Choose another picture" kind="quiet" onPress={() => go('/pictures')} />;
  return (
    // The way in stays on the screen however much of the page there is to scroll.
    <Screen edges={['top', 'left', 'right', 'bottom']} footer={
      <View style={st.foot}>
        <Button label="Start with Trellis" big onPress={() => go('/colour')} />
        {bigText ? null : other}
      </View>
    }>
      <Painting id="trellis" done={SAMPLE} width={Math.round(Math.min(width - 90, height * (height < 720 ? 0.28 : 0.36), 330))} label={say('A William Morris wallpaper of birds and roses, partly coloured')} />
      <Title>One small piece a day. One finished picture a year.</Title>
      <Body>Each day you colour one leaf, petal or feather of a real museum design. After 365 of them you have a picture worth printing.</Body>
      <Body>Miss a day and its piece waits for you. There is no streak to lose.</Body>
      {bigText ? other : null}
      <Muted>Your first {FREE_PIECES} pieces are free. After that, one payment opens all the pictures. No account, no ads.</Muted>
    </Screen>
  );
}

const st = StyleSheet.create({
  foot: { paddingHorizontal: S.m, paddingTop: S.s, paddingBottom: S.s, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center' },
});
