import { MARGEN_QR, modulosQr } from './codigo-qr.component';
import { crc32, dibujarEtiqueta, etiquetaJpg, nombreDeArchivo, zipSinCompresion } from './etiqueta-jpg';
import { leerZip, simularLienzo } from '../testing/lienzo';

describe('etiqueta en JPG', () => {
  it('dibuja cada módulo oscuro del QR y, debajo, el código y las líneas', () => {
    const dibujo = simularLienzo();

    const lienzo = dibujarEtiqueta({ codigo: 'RS-0004', lineas: ['Polera Eddie', 'Talla M · Negro'] });

    const oscuros = modulosQr('RS-0004').flat().filter(Boolean).length;
    // El primero es el fondo blanco, que cubre toda la etiqueta: el JPG no tiene transparencia.
    expect(dibujo.rectangulos[0]).toEqual([0, 0, lienzo.width, lienzo.height]);
    expect(dibujo.rectangulos).toHaveLength(oscuros + 1);
    // Módulos cuadrados de un número entero de píxeles, con el margen blanco alrededor.
    const [, , ancho, alto] = dibujo.rectangulos[1]!;
    expect(ancho).toBe(alto);
    expect(Number.isInteger(ancho)).toBe(true);
    expect(Math.min(...dibujo.rectangulos.slice(1).map((r) => r[1]!))).toBeGreaterThanOrEqual(32 + MARGEN_QR * ancho!);
    expect(dibujo.textos).toEqual(['RS-0004', 'Polera Eddie', 'Talla M · Negro']);
  });

  it('parte en renglones el nombre que no cabe en el ancho', () => {
    const dibujo = simularLienzo();

    dibujarEtiqueta({ codigo: 'RS-0010', lineas: ['Polera Guns N’ Roses Appetite for Destruction Edición Gira'] });

    expect(dibujo.textos.length).toBeGreaterThan(2);
    expect(dibujo.textos.slice(1).join(' ')).toBe('Polera Guns N’ Roses Appetite for Destruction Edición Gira');
    expect(dibujo.textos.every((t) => t.length * 15 <= 600 - 64)).toBe(true);
  });

  it('entrega la imagen como JPG', async () => {
    simularLienzo();

    const imagen = await etiquetaJpg({ codigo: 'RS-0004', lineas: [] });

    expect(imagen.type).toBe('image/jpeg');
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.92);
  });

  it('nombra el archivo por el código, sin signos que molesten al sistema', () => {
    expect(nombreDeArchivo('RS-0004', 'jpg')).toBe('RS-0004.jpg');
    expect(nombreDeArchivo('B/POL 03', 'jpg')).toBe('B_POL_03.jpg');
    expect(nombreDeArchivo('///', 'jpg')).toBe('etiqueta.jpg');
  });
});

describe('ZIP de etiquetas', () => {
  it('calcula el CRC-32 estándar', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('junta los archivos con sus nombres y su contenido íntegro', async () => {
    const archivo = (texto: string) => new TextEncoder().encode(texto);

    const zip = zipSinCompresion([
      { nombre: 'RS-0001.jpg', datos: archivo('primera') },
      { nombre: 'RS-0002.jpg', datos: archivo('segunda etiqueta') },
    ]);

    expect(zip.type).toBe('application/zip');
    expect(await leerZip(zip)).toEqual([
      { nombre: 'RS-0001.jpg', datos: 'primera', crc: crc32(archivo('primera')) },
      { nombre: 'RS-0002.jpg', datos: 'segunda etiqueta', crc: crc32(archivo('segunda etiqueta')) },
    ]);
  });
});

