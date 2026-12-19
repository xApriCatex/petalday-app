// The year so far: a mark for every day, in the colour of the piece done that day.
import { StyleSheet, Text, View } from 'react-native';

import { Body, H2, Screen } from '@/components/ui';
import { useToday } from '@/lib/clock';
import { daysInMonth, longDate, MONTHS } from '@/lib/dates';
import { parseKey } from '@/lib/model';
import { artOf, PICTURES } from '@/lib/pictures';
import { useData } from '@/lib/store';
import { say } from '@/lib/words';
import { progressOf } from '@/lib/year';
import { F, themed } from '@/theme';

const pad = (n: number) => String(n).padStart(2, '0');

/** Every month from the first to the last, as YYYY-MM, newest first. */
function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let y = Number(first.slice(0, 4));
  let m = Number(first.slice(5, 7));
  while (`${y}-${pad(m)}` <= last.slice(0, 7) && out.length < 240) {
    out.unshift(`${y}-${pad(m)}`);
    if (m === 12) { y++; m = 1; } else m++;
  }
  return out;
}

export default function Year() {
  const st = useSt();
  const d = useData();
  const day = useToday();
  const pic = d.settings.active;
  const started = d.started[pic];
  const { finishedOn } = progressOf(d, pic, day); // a finished year stops at its last piece
  const byDay = new Map<string, string[]>();
  for (const [k, on] of Object.entries(d.pieces)) {
    const p = parseKey(k);
    if (p?.pic === pic) byDay.set(on, [...(byDay.get(on) ?? []), artOf(pic).pieces[p.i].k]);
  }
  const marked = [...byDay.keys(), ...(started ? [started, finishedOn ?? day] : [])].sort();
  const months = marked.length ? monthsBetween(marked[0], marked[marked.length - 1]) : [];
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Body>{started ? `${PICTURES[pic].name}, started ${longDate(started)}.` : 'Your days will show here once you colour the first piece.'}</Body>
      {months.map(m => {
        const n = daysInMonth(Number(m.slice(0, 4)), Number(m.slice(5)));
        const days = Array.from({ length: n }, (_, i) => `${m}-${pad(i + 1)}`);
        const total = days.reduce((s, x) => s + (byDay.get(x)?.length ?? 0), 0);
        const on = days.flatMap((x, i) => { const c = byDay.get(x)?.length; return c ? [c > 1 ? `${i + 1} (${c} pieces)` : String(i + 1)] : []; });
        const title = `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
        return (
          <View key={m} style={{ gap: 8 }}>
            <H2>{title}</H2>
            <View style={st.grid} accessible accessibilityLabel={say(`${title}: ${total} ${total === 1 ? 'piece' : 'pieces'} coloured${on.length ? `, on ${on.join(', ')}` : ''}`)}>
              {days.map((x, i) => {
                const k = byDay.get(x);
                return (
                  <View key={x} style={[st.day, x === day && st.today, (x < started! || x > day) && !k && { opacity: 0.35 }]}>
                    <View style={[st.dot, k ? { backgroundColor: k[0], borderColor: k[0] } : null]} />
                    <Text style={st.num} maxFontSizeMultiplier={1.3}>{k && k.length > 1 ? `${i + 1} ·${k.length}` : i + 1}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </Screen>
  );
}

const useSt = themed(c => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  day: { width: '14.28%', alignItems: 'center', paddingVertical: 6, gap: 3, borderRadius: 8 },
  today: { backgroundColor: c.cardHigh },
  dot: { width: 24, height: 24, borderRadius: 4, borderWidth: 1, borderColor: c.faint },
  num: { fontFamily: F.sans, fontSize: 12, lineHeight: 16, color: c.muted, fontVariant: ['tabular-nums'] },
}));
