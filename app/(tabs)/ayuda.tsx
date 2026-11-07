import { View, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '@/lib/theme';
import { DESIGN_TOKENS } from '@/lib/designTokens';
import { Topbar, Card } from '@/components/ui/DesignComponents';
import { TText } from '@/components/ui/TText';
import { RESPUESTAS } from '@/lib/ayuda/respuestas';

const tokens = DESIGN_TOKENS;

export default function AyudaScreenNative() {
  const { c } = useTheme();

  return (
    <View style={[s.root, { backgroundColor: c.bg }]}>
      <Topbar title="Ayuda" subtitle="Respuestas cortas a lo que más se pregunta" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
        {/* Las mismas respuestas que la web: una sola fuente, sin manuales aparte. */}
        <View style={s.section}>
          {RESPUESTAS.map((r) => (
            <Card key={r.id}>
              <TText style={{ fontSize: 15, fontWeight: '600', color: c.text, marginBottom: 4 }}>
                {r.pregunta}
              </TText>
              <TText style={{ fontSize: 13, color: c.textSecondary, lineHeight: 18 }}>
                {r.respuesta}
              </TText>
            </Card>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingBottom: tokens.spacing.xxl,
  },
  section: {
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  sectionTitle: {
    fontSize: tokens.fontSize.lg,
    fontWeight: '600',
    marginBottom: tokens.spacing.xs,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    gap: tokens.spacing.sm,
  },
});
