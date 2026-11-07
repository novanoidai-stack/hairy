// Una foto de movil pesa megas y al modelo le da igual: se reduce antes de mandarla. Tambien evita
// topar con el limite del cuerpo de la peticion.
const LADO_MAXIMO = 1600;
const CALIDAD = 0.85;

export function reducirImagen(fichero: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onerror = () => rechazar(lector.error);
    lector.onload = () => {
      const original = String(lector.result);
      const img = new Image();
      // Lo que el navegador no sabe abrir se manda tal cual: que decida el servidor.
      img.onerror = () => resolver(original);
      img.onload = () => {
        const escala = Math.min(1, LADO_MAXIMO / Math.max(img.width, img.height));
        if (escala === 1) { resolver(original); return; }
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.round(img.width * escala);
        lienzo.height = Math.round(img.height * escala);
        lienzo.getContext('2d')?.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        resolver(lienzo.toDataURL('image/jpeg', CALIDAD));
      };
      img.src = original;
    };
    lector.readAsDataURL(fichero);
  });
}
