/** Descarga un archivo generado en el cliente. */
export function downloadFile(name: string, content: string, type: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  // revocar en el mismo tick puede cancelar la descarga en Firefox/Safari
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
