// jsdom no descarga imágenes, así que `load`/`error` nunca llegan y la cola de
// carátulas esperaría su timeout de 12 s. Acá se comportan como un navegador sin
// red (los tests ya corren offline): toda imagen falla enseguida.
const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
Object.defineProperty(HTMLImageElement.prototype, 'src', {
  ...src,
  set(this: HTMLImageElement, valor: string) {
    src.set!.call(this, valor);
    queueMicrotask(() => this.dispatchEvent(new Event('error')));
  },
});

// Como en Jasmine: cada test arranca con los espías limpios y los métodos originales de vuelta.
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
