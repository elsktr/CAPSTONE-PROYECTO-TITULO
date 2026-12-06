// Ayudas de prueba para lo que se dibuja en un lienzo y se empaqueta en un ZIP.

import { bytesDe } from '../shared/etiqueta-jpg';

/**
 * jsdom no dibuja: el lienzo se reemplaza por uno que anota lo que se le pide. Mide cada
 * letra como 15 píxeles, para poder probar que una línea larga se parte.
 */
export function simularLienzo() {
  const dibujo = { rectangulos: [] as number[][], textos: [] as string[] };
  const contexto = {
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect: (...r: number[]) => dibujo.rectangulos.push(r),
    fillText: (texto: string) => dibujo.textos.push(texto),
    measureText: (texto: string) => ({ width: texto.length * 15 }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contexto as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((listo) => listo(new Blob(['jpg'], { type: 'image/jpeg' })));
  return dibujo;
}

/** Los archivos de un ZIP sin comprimir, leídos desde su directorio central. */
export async function leerZip(zip: Blob): Promise<{ nombre: string; datos: string; crc: number }[]> {
  const bytes = await bytesDe(zip);
  const vista = new DataView(bytes.buffer);
  const fin = bytes.length - 22;
  if (vista.getUint32(fin, true) !== 0x06054b50) throw new Error('El ZIP no tiene la estructura esperada.');
  const cantidad = vista.getUint16(fin + 10, true);
  let central = vista.getUint32(fin + 16, true);
  const archivos = [];
  for (let i = 0; i < cantidad; i++) {
    if (vista.getUint32(central, true) !== 0x02014b50) throw new Error('El ZIP no tiene la estructura esperada.');
    const largoNombre = vista.getUint16(central + 28, true);
    const tamano = vista.getUint32(central + 24, true);
    const local = vista.getUint32(central + 42, true);
    if (vista.getUint32(local, true) !== 0x04034b50) throw new Error('El ZIP no tiene la estructura esperada.');
    const inicioDatos = local + 30 + vista.getUint16(local + 26, true);
    archivos.push({
      nombre: new TextDecoder().decode(bytes.slice(central + 46, central + 46 + largoNombre)),
      datos: new TextDecoder().decode(bytes.slice(inicioDatos, inicioDatos + tamano)),
      crc: vista.getUint32(central + 16, true),
    });
    central += 46 + largoNombre;
  }
  return archivos;
}
