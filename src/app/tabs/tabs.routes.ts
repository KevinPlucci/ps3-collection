import { Routes } from '@angular/router';
import { TabsPage } from './tabs.page';

export const routes: Routes = [
  {
    path: 'tabs',
    component: TabsPage,
    children: [
      {
        path: 'catalogo',
        loadComponent: () =>
          import('../features/catalog/catalog.page').then((m) => m.CatalogPage),
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('../features/placeholder/placeholder.page').then((m) => m.PlaceholderPage),
        data: { title: 'Dashboard', phase: 'Fase 3: estadísticas de tu colección — progreso por región, juegos por año y más.' },
      },
      {
        path: 'wishlist',
        loadComponent: () =>
          import('../features/placeholder/placeholder.page').then((m) => m.PlaceholderPage),
        data: { title: 'Wishlist', phase: 'Fase 4: tu lista de buscados con prioridades y precio máximo.' },
      },
      {
        path: 'ajustes',
        loadComponent: () =>
          import('../features/placeholder/placeholder.page').then((m) => m.PlaceholderPage),
        data: { title: 'Ajustes', phase: 'Fase 2: cuenta, sincronización e importación de respaldos.' },
      },
      {
        path: '',
        redirectTo: '/tabs/catalogo',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: '',
    redirectTo: '/tabs/catalogo',
    pathMatch: 'full',
  },
];
