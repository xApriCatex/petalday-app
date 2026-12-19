// The pictures. Each keeps its own year; changing over loses nothing.
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Image, useWindowDimensions, View } from 'react-native';

import { attempt } from '@/components/attempt';
import { notify } from '@/components/confirm';
import { mount } from '@/components/painting';
import { Body, Button, Card, H2, Muted, Screen } from '@/components/ui';
import { useToday } from '@/lib/clock';
import { PIC_IDS, PICTURES, PIECES } from '@/lib/pictures';
import { setSetting, useData } from '@/lib/store';
import { progressOf } from '@/lib/year';

export default function Pictures() {
  const d = useData();
  const day = useToday();
  const width = Math.min(useWindowDimensions().width - 100, 300);
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Body>Each picture keeps its own days. You can change over at any time and nothing is lost.</Body>
      {PIC_IDS.map(id => {
        const x = PICTURES[id];
        const p = progressOf(d, id, day);
        const on = d.settings.active === id;
        return (
          <Card key={id}>
            <H2>{x.name}</H2>
            <Muted>{x.by}</Muted>
            <View style={mount}>
              <Image source={x.small} style={{ width, height: Math.round((width * x.h) / x.w) }} accessible accessibilityRole="image" accessibilityLabel={`${x.name}, finished`} />
            </View>
            <Body>{`${p.count ? `${p.count} of ${PIECES} coloured` : 'Not started'}${on ? '. This is your picture now.' : ''}`}</Body>
            {!on && <Button label={`Colour ${x.name}`} onPress={() => { if (attempt(() => setSetting('active', id))) router.dismissTo('/'); }} />}
            <Muted>{x.about} Marked public domain by the museum, which has no part in this app.</Muted>
            <Button label="See the original" kind="quiet" hint="Opens the museum's page in your browser"
              onPress={() => { Linking.openURL(x.url).catch(() => notify("Couldn't open the page", x.url)); }} />
          </Card>
        );
      })}
    </Screen>
  );
}
