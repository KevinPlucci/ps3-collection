const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface ContenidoMail {
  titulo: string;
  /** texto fijo de la app (puede llevar HTML) */
  texto: string;
  boton: string;
  link: string;
  pie: string;
  sitio: string;
}

/** HTML del mail, con el diseño oscuro de la app (antes, las plantillas de Supabase). */
export function plantilla(c: ContenidoMail): string {
  return `<div style="background:#0f1115;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;">
  <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#181c24;border:1px solid #2a3040;border-radius:16px;overflow:hidden;">
    <tr><td style="padding:32px 28px;text-align:center;">
      <div style="font-size:40px;line-height:1;margin-bottom:8px;">🎮</div>
      <h1 style="margin:0 0 4px;color:#e8eaf0;font-size:20px;">Mi Colección <span style="color:#8ab4ff;">PS3</span></h1>
      <p style="color:#8b93a7;font-size:13px;margin:0 0 24px;">Catálogo físico mundial de PlayStation 3</p>
      <h2 style="color:#e8eaf0;font-size:17px;margin:0 0 12px;">${c.titulo}</h2>
      <p style="color:#c3c9d6;font-size:14px;line-height:1.6;margin:0 0 24px;">${c.texto}</p>
      <a href="${escapar(c.link)}" style="display:inline-block;background:linear-gradient(120deg,#2b62c4,#5b3fb8);color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:13px 32px;border-radius:10px;">${c.boton}</a>
      <p style="color:#6b7280;font-size:12px;line-height:1.6;margin:24px 0 0;">${c.pie}</p>
    </td></tr>
  </table>
  <p style="text-align:center;color:#4b5160;font-size:11px;margin-top:16px;">Mi Colección PS3 · ${escapar(c.sitio)}</p>
</div>`;
}
