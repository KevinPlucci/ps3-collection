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
          import('../features/dashboard/dashboard.page').then((m) => m.DashboardPage),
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
          import('../features/settings/settings.page').then((m) => m.SettingsPage),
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
