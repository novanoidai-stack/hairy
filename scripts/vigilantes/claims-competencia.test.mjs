// Pruebas de claims-competencia, incluida la SALIDA real del generador SEO: estas paginas estan
// en .gitignore, y por eso sus valoraciones inventadas pasaron meses sin que nadie las viera.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analizarTexto, revisionCaducada } from './claims-competencia.mjs';
import { generatePage, salonesDelServicio } from '../seo/generate-seo-pages.mjs';
import { SERVICIOS_TECNICOS } from '../seo/services-data.mjs';

const CIUDAD = { ciudad: 'Almeria', provincia: 'Almeria', citySlug: 'almeria', lat: 36.8, lng: -2.4 };
const BALAYAGE = SERVICIOS_TECNICOS.find((s) => s.slug === 'balayage');
const SALON = {
  slug: 'salon-real',
  nombre: 'Salon Real',
  direccion: 'Calle Real 1',
  ciudad: 'Almeria',
  valoracion: 4.2,
  resenas: 7,
  servicios: [{ nombre: 'Balayage completo', precio: 80, duracion: 150 }],
};

const nodosJsonLd = (html) =>
  [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].flatMap((m) => {
    const d = JSON.parse(m[1]);
    return Array.isArray(d) ? d : [d];
  });

describe('claims-competencia: textos', () => {
  it('caza la cifra falsa de Treatwell en cualquier orden', () => {
    assert.equal(analizarTexto('Treatwell cobra hasta un 35% por cliente', 'x').length, 1);
    assert.equal(analizarTexto('un 35% de comision de Treatwell', 'x').length, 1);
  });

  it('deja pasar la cifra publicada', () => {
    assert.deepEqual(analizarTexto('Treatwell cobra un 25% por cliente nuevo', 'x'), []);
  });

  it('caza valoraciones y telefonos escritos a mano', () => {
    const claves = analizarTexto("ratingValue: 4.9, telephone: '+34 910 00 00 00'", 'x').map((h) => h.clave);
    assert.ok(claves.some((c) => c.includes('valoracion-inventada')));
    assert.ok(claves.some((c) => c.includes('telefono-inventado')));
  });

  it('no se promete cobrar acercando la tarjeta al movil, y si se puede decir que no existe', () => {
    const claves = (texto) => analizarTexto(texto, 'x.mjs').map((h) => h.clave).join();
    assert.match(claves('Mecha soporta Stripe Terminal y Tap to Pay'), /cobro-con-el-movil/);
    assert.match(claves('Cobras arrimando la tarjeta al móvil (Tap to Pay)'), /cobro-con-el-movil/);
    assert.equal(claves('Mecha no soporta Tap to Pay. Booksy cobra el 0,99 % en Tap to Pay'), '');
  });

  it('la revision de tarifas avisa pasados 6 meses y no antes', () => {
    assert.deepEqual(revisionCaducada('2026-11-06', new Date('2027-04-01')), []);
    assert.equal(revisionCaducada('2026-11-06', new Date('2027-06-01'))[0].nivel, 'aviso');
  });
});

describe('generador SEO: solo datos reales', () => {
  it('una ciudad sin salones no inventa ninguno', () => {
    const { html } = generatePage(CIUDAD, BALAYAGE, []);
    assert.doesNotMatch(html, /Mecha Partner|Certificado Mecha|clientas satisfechas|\+34 910|Los Mejores/i);
    assert.match(html, /Todavía no hay salones de Almeria/);
    for (const nodo of nodosJsonLd(html)) {
      assert.equal(nodo.aggregateRating, undefined);
      assert.notEqual(nodo['@type'], 'HairSalon');
    }
  });

  it('un salon real sale con su valoracion real', () => {
    const { html } = generatePage(CIUDAD, BALAYAGE, [SALON]);
    assert.match(html, /Salon Real/);
    assert.match(html, /4,2/);
    assert.match(html, /7 reseñas/);
    assert.doesNotMatch(html, /4[,.]9/);
  });

  it('un salon sin resenas no enseña estrellas', () => {
    const { html } = generatePage(CIUDAD, BALAYAGE, [{ ...SALON, valoracion: 0, resenas: 0 }]);
    assert.match(html, /Salon Real/);
    assert.doesNotMatch(html, /★/);
  });

  it('no se lista un salon para un servicio que no ofrece', () => {
    const barberia = { ...SALON, servicios: [{ nombre: 'Corte de caballero', precio: 15, duracion: 30 }] };
    assert.deepEqual(salonesDelServicio([barberia], BALAYAGE), []);
    assert.doesNotMatch(generatePage(CIUDAD, BALAYAGE, [barberia]).html, /Salon Real/);
  });
});
