import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { LayoutService } from '../../core/services/layout.service';
import { PortalShellComponent } from '../portal-shell/portal-shell.component';

@Component({
  selector: 'app-admin-layout',
  imports: [PortalShellComponent],
  template: `<app-portal-shell portal="admin" />`,
})
export class AdminLayoutComponent implements OnInit, OnDestroy {
  private readonly layout = inject(LayoutService);

  ngOnInit(): void {
    this.layout.setRole('admin');
  }

  ngOnDestroy(): void {
    this.layout.setRole(null);
  }
}
