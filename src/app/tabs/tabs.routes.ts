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
        path: 'mios',
        loadComponent: () =>
          import('../features/mine/mine.page').then((m) => m.MinePage),
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('../features/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'wishlist',
        loadComponent: () =>
          import('../features/wishlist/wishlist.page').then((m) => m.WishlistPage),
      },
      {
        path: 'escanear',
        loadComponent: () =>
          import('../features/scanner/scanner.page').then((m) => m.ScannerPage),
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
