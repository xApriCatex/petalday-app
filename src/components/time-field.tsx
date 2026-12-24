// A time of day, with the iPhone's own compact picker.
import DateTimePicker from '@react-native-community/datetimepicker';
import { StyleSheet, Text, View } from 'react-native';

import { useBigText, useSt } from '@/components/ui';
import { useC } from '@/theme';

/** `at` is minutes after midnight. */
export type TimeFieldProps = { label: string; at: number; onChange: (at: number) => void };

export function TimeField({ label, at, onChange }: TimeFieldProps) {
  const st = useSt();
  const c = useC();
  const big = useBigText();
  return (
    <View style={[st.row, big && own.stacked]}>
      <Text style={st.rowText}>{label}</Text>
      <DateTimePicker
        // On a fixed winter day, so that no clock change can move the time shown.
        value={new Date(2001, 0, 15, Math.floor(at / 60), at % 60)}
        mode="time"
        display="compact"
        themeVariant={c.scheme}
        accentColor={c.accent}
        onValueChange={(_, d) => onChange(d.getHours() * 60 + d.getMinutes())}
        accessibilityLabel={label}
        testID="remind-time"
      />
    </View>
  );
}

const own = StyleSheet.create({ stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 } });
