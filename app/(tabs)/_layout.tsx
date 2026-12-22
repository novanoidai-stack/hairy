import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { BarraGlobal } from '@/components/layout/BarraGlobal';
import { MobileTabBar } from '@/components/layout/MobileTabBar';
import { GateFichaje } from '@/components/jornada/GateFichaje';
import { AvisoCobroFallido } from '@/components/acceso/AvisoCobroFallido';
import { CobroHecho } from '@/components/club/CobroHecho';

export default function TabsLayout({ children }: { children?: React.ReactNode }) {
  const { c } = useTheme();
  const { isDesktop } = useResponsive();

  if (isDesktop) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <BarraGlobal />
        <AvisoCobroFallido />
        <View style={{ flex: 1 }}>
          <Tabs screenOptions={{ headerShown: false, tabBarStyle: { display: 'none' } as any, unmountOnBlur: true, sceneStyle: { backgroundColor: c.bg } } as any}>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="salon" />
            <Tabs.Screen name="red" />
            <Tabs.Screen name="club" />
            <Tabs.Screen name="mi-jornada" />
            <Tabs.Screen name="caja" />
            <Tabs.Screen name="presupuestos" />
            <Tabs.Screen name="bandeja" />
            <Tabs.Screen name="lista-espera" />
            <Tabs.Screen name="citas" />
            <Tabs.Screen name="clientes" />
            <Tabs.Screen name="campanas" />
            <Tabs.Screen name="equipo" />
            <Tabs.Screen name="inventario" />
            <Tabs.Screen name="informes" />
            <Tabs.Screen name="configuracion" />
            <Tabs.Screen name="resenas" />
            <Tabs.Screen name="ayuda" />
          </Tabs>
        </View>
        {/* Control horario: aviso (o bloqueo, si el salon lo activa) de fichaje. */}
        <GateFichaje />
        <CobroHecho />
      </View>
    );
  }

  // Movil/tablet: barra inferior custom con destinos primarios + hoja "Mas".
  // Antes la barra nativa montaba las 9 pestanas a la vez y se amontonaban; el
  // gating por rol y el overflow viven ahora en MobileTabBar. Mantenemos todas
  // las Tabs.Screen registradas para que las rutas existan (la barra decide que
  // mostrar y como navegar).
  return (
    <>
    <GateFichaje />
    <AvisoCobroFallido />
    <CobroHecho />
    <Tabs
      tabBar={(props) => <MobileTabBar state={props.state} navigation={props.navigation} />}
      screenOptions={{
        headerShown: false,
        unmountOnBlur: true,
        // sceneStyle: fondo solido en el contenedor de escena de bottom-tabs. Sin
        // esto, una pantalla mas corta que el viewport dejaba ver la de detras.
        sceneStyle: { backgroundColor: c.bg },
      } as any}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="salon" />
      <Tabs.Screen name="red" />
      <Tabs.Screen name="club" />
      <Tabs.Screen name="mi-jornada" />
      <Tabs.Screen name="caja" />
      <Tabs.Screen name="presupuestos" />
      <Tabs.Screen name="bandeja" />
      <Tabs.Screen name="lista-espera" />
      <Tabs.Screen name="citas" />
      <Tabs.Screen name="clientes" />
      <Tabs.Screen name="campanas" />
      <Tabs.Screen name="resenas" />
      <Tabs.Screen name="equipo" />
      <Tabs.Screen name="inventario" />
      <Tabs.Screen name="informes" />
      <Tabs.Screen name="configuracion" />
      <Tabs.Screen name="ayuda" />
      {/* OJO: nada de repetir un name aqui. "lista-espera" estaba declarado dos
          veces y expo-router lanzaba "Screen names must be unique", que tumbaba
          TODA la app en movil/tablet (pantalla de error global). */}
    </Tabs>
    </>
  );
}
