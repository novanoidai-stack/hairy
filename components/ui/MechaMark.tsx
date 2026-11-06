import React from 'react';
import { View, Text, StyleSheet, Platform, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export const MECHA_FIRE_COLOR = '#D83A00';

export const WORDMARK_FONT_FAMILY = Platform.select({
  web: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', Inter, 'Helvetica Neue', Arial, sans-serif",
  default: undefined,
});

// La m de Mecha: dos arcos, y el ultimo trazo se afila como un mechon. El mismo trazado que
// web/favicon.svg y web/assets/logo-*.svg.
export const MECHA_MARK_PATH =
  'M7 60V27C7 15 14 8 22 8c6 0 10 3 12 8 3-5 7-8 13-8 7 0 11 5 11 13 0 14-7 23-9 39-5-14-3-26 0-36 1-5 0-8-4-8-5 0-9 5-9 12v32H25V30c0-7-2-11-6-11-4 0-7 4-7 9v32Z';

export function MechaMark({
  size = 30,
  color = '#1D1D1F',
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
  color = '#1D1D1F',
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

export function MechaLogo({ size = 22, color = '#1D1D1F' }: { size?: number; color?: string }) {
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
