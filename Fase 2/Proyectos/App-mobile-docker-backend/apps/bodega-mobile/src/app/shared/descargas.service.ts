import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';

/**
 * Guarda en el equipo un archivo generado por la app, como una etiqueta en JPG. En el
 * navegador se descarga; en la app instalada, que no puede descargar, se ofrece con el
 * menú de compartir del teléfono (para guardarlo, enviarlo o imprimirlo desde otra app).
 */
@Injectable({ providedIn: 'root' })
export class DescargasService {
  private readonly nativa = Capacitor.isNativePlatform();

  /** Si este equipo puede guardar o compartir archivos desde la app. */
  readonly disponible = !this.nativa || typeof navigator.share === 'function';

  async guardar(archivo: Blob, nombre: string): Promise<void> {
    if (this.nativa) {
      await navigator.share({ files: [new File([archivo], nombre, { type: archivo.type })], title: nombre });
      return;
    }
    const direccion = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');
    enlace.href = direccion;
    enlace.download = nombre;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    // El navegador ya tomó el archivo; liberarlo enseguida podría cortar la descarga.
    setTimeout(() => URL.revokeObjectURL(direccion), 60_000);
  }
}
