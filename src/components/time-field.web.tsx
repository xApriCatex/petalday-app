// Browser preview version of the time picker.
import { Text, View } from 'react-native';

import { useSt } from '@/components/ui';
import { useC } from '@/theme';

import type { TimeFieldProps } from './time-field';

const two = (n: number) => String(n).padStart(2, '0');

export function TimeField({ label, at, onChange }: TimeFieldProps) {
  const st = useSt();
  const c = useC();
  return (
    <View style={[st.row, { flexWrap: 'wrap' }]}>
      <Text style={st.rowText}>{label}</Text>
      <input type="time" aria-label={label} value={`${two(Math.floor(at / 60))}:${two(at % 60)}`}
        onChange={e => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (m) onChange(Number(m[1]) * 60 + Number(m[2])); }}
        style={{ background: c.cardHigh, color: c.text, border: `1px solid ${c.line}`, borderRadius: 10, padding: '6px 10px', fontSize: 17, colorScheme: c.scheme }} />
    </View>
  );
}
