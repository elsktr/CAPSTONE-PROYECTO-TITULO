import { MARGEN_QR, modulosQr } from './codigo-qr.component';

/** Lo que lleva una etiqueta: el texto del código QR y las líneas que van debajo. */
export interface ContenidoEtiqueta {
  /** Texto codificado en el QR; también es la primera línea, destacada. */
  codigo: string;
  /** Líneas bajo el código, por ejemplo el producto y su talla y color. */
  lineas: string[];
}

const ANCHO = 600;
const RELLENO = 32;
/** Lado máximo del código, en píxeles: a este tamaño se lee bien impreso y en pantalla. */
const LADO_QR = ANCHO - RELLENO * 2;
const CALIDAD_JPG = 0.92;
const FUENTE = 'Arial, Helvetica, sans-serif';

/** Cada línea de texto de la etiqueta, con su fuente y su alto. */
const ESTILO_CODIGO = { fuente: `bold 44px ${FUENTE}`, alto: 52, color: '#000' };
const ESTILO_LINEA = { fuente: `28px ${FUENTE}`, alto: 36, color: '#000' };

/**
 * Dibuja la etiqueta en un lienzo: el código QR negro sobre blanco, con su margen, y debajo
 * el código y las líneas, centrados. Una línea más ancha que la etiqueta se parte en palabras.
 */
export function dibujarEtiqueta(contenido: ContenidoEtiqueta, documento: Document = document): HTMLCanvasElement {
  const modulos = modulosQr(contenido.codigo);
  const ladoEnModulos = modulos.length + MARGEN_QR * 2;
  // Módulos de un número entero de píxeles: sin bordes difusos que confundan al lector.
  const escala = Math.floor(LADO_QR / ladoEnModulos);
  const ladoQr = escala * ladoEnModulos;

  const lienzo = documento.createElement('canvas');
  const medir = lienzo.getContext('2d');
  if (!medir) {
    throw new Error('Este navegador no puede generar imágenes.');
  }
  const renglones = [
    { texto: contenido.codigo, ...ESTILO_CODIGO },
    ...contenido.lineas.flatMap((linea) => partir(medir, linea, ESTILO_LINEA.fuente).map((texto) => ({ texto, ...ESTILO_LINEA }))),
  ];

  lienzo.width = ANCHO;
  lienzo.height = RELLENO + ladoQr + 12 + renglones.reduce((suma, r) => suma + r.alto, 0) + RELLENO;
  const ctx = lienzo.getContext('2d')!;
  // El JPG no tiene transparencia: el fondo va blanco explícito.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);

  const origenX = Math.round((ANCHO - ladoQr) / 2);
  ctx.fillStyle = '#000';
  modulos.forEach((fila, y) =>
    fila.forEach((oscuro, x) => {
      if (oscuro) {
        ctx.fillRect(origenX + (x + MARGEN_QR) * escala, RELLENO + (y + MARGEN_QR) * escala, escala, escala);
      }
    }),
  );

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let y = RELLENO + ladoQr + 12;
  for (const renglon of renglones) {
    ctx.font = renglon.fuente;
    ctx.fillStyle = renglon.color;
    ctx.fillText(renglon.texto, ANCHO / 2, y);
    y += renglon.alto;
  }
  return lienzo;
}

/** La etiqueta como imagen JPG. */
export function etiquetaJpg(contenido: ContenidoEtiqueta, documento: Document = document): Promise<Blob> {
  const lienzo = dibujarEtiqueta(contenido, documento);
  return new Promise((resolver, rechazar) =>
    lienzo.toBlob((imagen) => (imagen ? resolver(imagen) : rechazar(new Error('No se pudo generar la imagen.'))), 'image/jpeg', CALIDAD_JPG),
  );
}

/** Los bytes de un archivo generado, para meterlo en un ZIP. */
export function bytesDe(archivo: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(new Uint8Array(lector.result as ArrayBuffer));
    lector.onerror = () => rechazar(lector.error ?? new Error('No se pudo leer la imagen.'));
    lector.readAsArrayBuffer(archivo);
  });
}

/** Parte el texto en renglones que caben en el ancho de la etiqueta. */
function partir(ctx: CanvasRenderingContext2D, texto: string, fuente: string): string[] {
  ctx.font = fuente;
  const ancho = ANCHO - RELLENO * 2;
  const renglones: string[] = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const probado = actual ? `${actual} ${palabra}` : palabra;
    if (actual && ctx.measureText(probado).width > ancho) {
      renglones.push(actual);
      actual = palabra;
    } else {
      actual = probado;
    }
  }
  return actual ? [...renglones, actual] : renglones;
}

/** Nombre de archivo seguro a partir de un código: `RS-0004` queda igual, otros signos se quitan. */
export function nombreDeArchivo(codigo: string, extension: string): string {
  const limpio = codigo.normalize('NFD').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${limpio || 'etiqueta'}.${extension}`;
}

// --- Archivo ZIP, para bajar muchas etiquetas de una vez ---

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

/** CRC-32 de los datos, el que exige el formato ZIP para verificar cada archivo. */
export function crc32(datos: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of datos) {
    crc = TABLA_CRC[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Junta los archivos en un ZIP sin comprimir: los JPG ya vienen comprimidos y así no hace
 * falta una librería. Los nombres van en UTF-8.
 */
export function zipSinCompresion(archivos: { nombre: string; datos: Uint8Array<ArrayBuffer> }[], fecha = new Date()): Blob {
  const codificador = new TextEncoder();
  // Hora y fecha en el formato de MS-DOS que usa el ZIP.
  const hora = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | Math.floor(fecha.getSeconds() / 2);
  const dia = ((Math.max(fecha.getFullYear(), 1980) - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
  const UTF8 = 0x0800;

  const partes: BlobPart[] = [];
  const directorio: Uint8Array<ArrayBuffer>[] = [];
  let desplazamiento = 0;
  for (const { nombre, datos } of archivos) {
    const bytesNombre = codificador.encode(nombre);
    const crc = crc32(datos);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, UTF8, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, hora, true);
    local.setUint16(12, dia, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, bytesNombre.length, true);
    local.setUint16(28, 0, true);
    partes.push(local.buffer, bytesNombre, datos);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, UTF8, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, hora, true);
    central.setUint16(14, dia, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, datos.length, true);
    central.setUint32(24, datos.length, true);
    central.setUint16(28, bytesNombre.length, true);
    central.setUint32(42, desplazamiento, true);
    directorio.push(new Uint8Array(central.buffer), bytesNombre);

    desplazamiento += 30 + bytesNombre.length + datos.length;
  }
  const largoDirectorio = directorio.reduce((suma, parte) => suma + parte.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, largoDirectorio, true);
  fin.setUint32(16, desplazamiento, true);
  return new Blob([...partes, ...directorio, fin.buffer], { type: 'application/zip' });
}
