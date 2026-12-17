import React from 'react';
import { View, Text, StyleSheet, Platform, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { DESIGN_TOKENS } from '@/lib/designTokens';

export const MECHA_FIRE_COLOR = DESIGN_TOKENS.primary;

export const WORDMARK_FONT_FAMILY = Platform.select({
  web: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', Inter, 'Helvetica Neue', Arial, sans-serif",
  default: undefined,
});

// La marca de Mecha: dos mechones que se abren como una llama. El mismo trazado que
// web/favicon.svg y web/assets/logo-*.svg.
export const MECHA_MARK_PATH =
  'M32 3C20 17 12 29 12 42c0 11 8 19 18 19C21 53 20 41 27 30c3-5 5-12 5-27Zm3 12c2 10 7 15 11 22 3 6 3 13-1 18 7-4 11-11 11-19 0-10-11-13-21-21Z';

export function MechaMark({
  size = 30,
  color = DESIGN_TOKENS.text,
  style,
}: {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Path d={MECHA_MARK_PATH} fill={color} />
      </Svg>
    </View>
  );
}

export function MechaWordmark({
  size = 22,
  color = DESIGN_TOKENS.text,
  style,
}: {
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text style={[s.palabra, { fontSize: size, color, fontFamily: WORDMARK_FONT_FAMILY }, style]}>Mecha</Text>
  );
}

export function MechaLogo({ size = 22, color = DESIGN_TOKENS.text }: { size?: number; color?: string }) {
  return (
    <View style={s.fila}>
      <MechaMark size={size} color={color} />
      <MechaWordmark size={size} color={color} />
    </View>
  );
}

const s = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  palabra: { fontWeight: '600', letterSpacing: -0.5 },
});
