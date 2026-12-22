// Ejecutar: deno test --no-check --sloppy-imports lib/negocio/redes.test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { enlaceDeRed, REDES, tieneRedes, usuarioDeRed, type Red } from './redes.ts';

const enlace = (red: Red, texto: string) => {
  const r = enlaceDeRed(red, texto);
  assert(!('error' in r), `${red} "${texto}": ${'error' in r ? r.error : ''}`);
  return r.enlace;
};
const error = (red: Red, texto: string) => {
  const r = enlaceDeRed(red, texto);
  assert('error' in r, `${red} "${texto}" ha colado: ${'enlace' in r ? r.enlace : ''}`);
  return r.error;
};

Deno.test('con el usuario basta, con arroba o sin ella', () => {
  assertEquals(enlace('instagram', '@el.local_28'), 'https://www.instagram.com/el.local_28');
  assertEquals(enlace('tiktok', ' ellocal '), 'https://www.tiktok.com/@ellocal');
  assertEquals(enlace('youtube', '@ellocal'), 'https://www.youtube.com/@ellocal');
  assertEquals(enlace('twitch', 'el_local'), 'https://www.twitch.tv/el_local');
  assertEquals(enlace('facebook', 'el.local'), 'https://www.facebook.com/el.local');
});

Deno.test('un enlace pegado se queda en el perfil, sin lo que cuelga detras', () => {
  assertEquals(enlace('instagram', 'https://www.instagram.com/ellocal/?igsh=MWx0&utm_source=qr'), 'https://www.instagram.com/ellocal');
  assertEquals(enlace('instagram', 'instagram.com/ellocal'), 'https://www.instagram.com/ellocal');
  assertEquals(enlace('instagram', 'HTTP://Instagram.com/ElLocal/'), 'https://www.instagram.com/ElLocal');
  assertEquals(enlace('tiktok', 'https://www.tiktok.com/@ellocal?lang=es'), 'https://www.tiktok.com/@ellocal');
  assertEquals(enlace('tiktok', 'https://www.tiktok.com/@ellocal/video/7301234567890'), 'https://www.tiktok.com/@ellocal');
  assertEquals(enlace('youtube', 'https://m.youtube.com/@ellocal/videos'), 'https://www.youtube.com/@ellocal');
  assertEquals(enlace('youtube', 'https://www.youtube.com/channel/UCabc123_-x'), 'https://www.youtube.com/channel/UCabc123_-x');
  assertEquals(enlace('twitch', 'twitch.tv/ellocal'), 'https://www.twitch.tv/ellocal');
  assertEquals(enlace('facebook', 'https://es-es.facebook.com/ellocal'), 'https://www.facebook.com/ellocal');
  assertEquals(enlace('facebook', 'https://www.facebook.com/profile.php?id=100012345&sk=about'), 'https://www.facebook.com/profile.php?id=100012345');
  assertEquals(enlace('facebook', 'https://www.facebook.com/people/El-Local/100012345/'), 'https://www.facebook.com/people/El-Local/100012345');
});

Deno.test('vacio se quita', () => {
  for (const r of REDES) assertEquals(enlaceDeRed(r, '   '), { enlace: null });
});

Deno.test('en la casilla que no es, se dice de cual es', () => {
  assertEquals(error('instagram', 'https://www.tiktok.com/@ellocal'), 'Ese enlace es de TikTok. Ponlo en su casilla.');
  assertEquals(error('youtube', 'twitch.tv/ellocal'), 'Ese enlace es de Twitch. Ponlo en su casilla.');
  assertEquals(error('facebook', 'https://ellocal.com/contacto'), 'Ese enlace no es de Facebook.');
  // Un dominio que solo se parece no cuela.
  error('instagram', 'https://instagram.com.malo.es/ellocal');
  error('instagram', 'https://noinstagram.com/ellocal');
});

Deno.test('una publicacion suelta no es un perfil', () => {
  for (const [r, u] of [
    ['instagram', 'https://www.instagram.com/p/Cxyz123/'], ['instagram', 'https://www.instagram.com/reel/Cxyz/'], ['instagram', 'https://www.instagram.com/'],
    ['youtube', 'https://youtu.be/dQw4w9WgXcQ'], ['youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'], ['youtube', 'https://www.youtube.com/shorts/abc'],
    ['tiktok', 'https://vm.tiktok.com/ZMabc/'], ['facebook', 'https://www.facebook.com/photo.php?fbid=1'], ['twitch', 'https://www.twitch.tv/videos/12345'],
  ] as Array<[Red, string]>) error(r, u);
});

Deno.test('un usuario imposible no se guarda', () => {
  error('instagram', 'el local');
  error('instagram', 'ellocal!');
  error('twitch', 'el.local');
  error('instagram', '<script>');
  error('instagram', 'javascript:alert(1)');
});

Deno.test('todo lo que sale lo admite la base de datos', () => {
  const vale = /^https:\/\/[^\s<>"]{3,200}$/;
  for (const r of REDES) assert(vale.test(enlace(r, 'ellocal')!), r);
  assert(vale.test(enlace('youtube', 'peluquería')!));
  assert(vale.test(enlace('facebook', 'https://www.facebook.com/peluquería-ana')!));
});

Deno.test('lo guardado se ensena como usuario, y volver a guardarlo no lo cambia', () => {
  assertEquals(usuarioDeRed('instagram', 'https://www.instagram.com/ellocal'), '@ellocal');
  assertEquals(usuarioDeRed('youtube', 'https://www.youtube.com/channel/UCabc'), 'youtube.com/channel/UCabc');
  assertEquals(usuarioDeRed('facebook', 'https://www.facebook.com/profile.php?id=1'), 'facebook.com/profile.php?id=1');
  assertEquals(usuarioDeRed('tiktok', null), '');
  for (const [r, t] of [['instagram', 'ellocal'], ['tiktok', '@el.local'], ['youtube', 'youtube.com/channel/UCabc'], ['youtube', 'peluquería'], ['facebook', 'facebook.com/profile.php?id=99'], ['facebook', 'facebook.com/people/El-Local/12'], ['twitch', 'ellocal']] as Array<[Red, string]>) {
    const e = enlace(r, t);
    assertEquals(enlace(r, usuarioDeRed(r, e)), e, t);
  }
});

Deno.test('solo se piden a quien tiene web donde ensenarlas, o a quien ya las puso', () => {
  assertEquals(tieneRedes({ paginas: { inicio: true } }, {}), true);
  assertEquals(tieneRedes({ paginas: { inicio: false } }, {}), false);
  assertEquals(tieneRedes(null, null), false);
  assertEquals(tieneRedes({ paginas: { inicio: false } }, { twitch: 'https://www.twitch.tv/ellocal' }), true);
});
