import { Pipe, PipeTransform, inject } from '@angular/core';
import { MonedaService } from '../core/moneda.service';

/**
 * Un precio en dólares, mostrado en la moneda elegida en Ajustes.
 * Impuro a propósito: si se cambia la moneda o la cotización, se vuelve a pintar.
 */
@Pipe({ name: 'precio', standalone: true, pure: false })
export class PrecioPipe implements PipeTransform {
  private readonly moneda = inject(MonedaService);

  transform(usd: number | null | undefined): string {
    return usd === null || usd === undefined ? '' : this.moneda.formato(usd);
  }
}
