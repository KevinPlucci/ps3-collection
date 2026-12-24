import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AlertController, ToastController } from '@ionic/angular';
import { AdminService, UsuarioAdmin } from '../../core/admin.service';
import { AuthService } from '../../core/auth.service';
import { hasta } from '../../testing/fake-api';
import { AdminUsuariosComponent } from './admin-usuarios.component';

const u = (id: string, mas: Partial<UsuarioAdmin> = {}): UsuarioAdmin => ({
  id, email: `${id}@prueba.local`, nombre: id, alta: '2026-01-01T00:00:00Z', confirmado: true, suspendido: false, esDemo: false,
  rol: 'usuario', fijo: false, ediciones: 0, publicaciones: 0, ...mas,
});

describe('AdminUsuariosComponent', () => {
  let confirma: boolean;
  const admin = { usuarios: vi.fn(), cambiarUsuario: vi.fn(async () => undefined) };

  async function abrir(lista: UsuarioAdmin[]) {
    admin.usuarios.mockReset().mockResolvedValue({ total: lista.length, porPagina: 30, usuarios: lista });
    admin.cambiarUsuario.mockClear();
    TestBed.configureTestingModule({
      imports: [AdminUsuariosComponent],
      providers: [
        { provide: AdminService, useValue: admin },
        { provide: AuthService, useValue: { user: signal({ id: 'yo' }) } },
        { provide: AlertController, useValue: { create: async () => ({ present: async () => undefined, onDidDismiss: async () => ({ role: confirma ? 'confirm' : 'cancel' }) }) } },
        { provide: ToastController, useValue: { create: async () => ({ present: async () => undefined }) } },
      ],
    });
    const f = TestBed.createComponent(AdminUsuariosComponent);
    f.detectChanges();
    await hasta(() => { f.detectChanges(); return f.nativeElement.querySelectorAll('article').length === lista.length; });
    return f;
  }

  it('no ofrece tocar tu cuenta, la demo ni un administrador fijo', async () => {
    const f = await abrir([u('yo'), u('demo', { esDemo: true }), u('fijo', { fijo: true, rol: 'admin' }), u('ana')]);
    const conAcciones = [...f.nativeElement.querySelectorAll('article')].filter((a: Element) => a.querySelector('.acciones')) as Element[];
    expect(conAcciones.map((a) => a.querySelector('b')!.textContent)).toEqual(['ana@prueba.local']);
  });

  it('suspender pide confirmación', async () => {
    confirma = false;
    const f = await abrir([u('ana')]);
    const suspender = () => (f.nativeElement.querySelector('.peligro') as HTMLButtonElement).click();
    suspender();
    await new Promise((r) => setTimeout(r));
    expect(admin.cambiarUsuario).not.toHaveBeenCalled();
    confirma = true;
    suspender();
    await hasta(() => admin.cambiarUsuario.mock.calls.length === 1);
    expect(admin.cambiarUsuario).toHaveBeenCalledWith('ana', { suspendido: true });
  });
});
