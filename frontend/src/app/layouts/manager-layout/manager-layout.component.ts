import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { LayoutService } from '../../core/services/layout.service';
import { PortalShellComponent } from '../portal-shell/portal-shell.component';

@Component({
  selector: 'app-manager-layout',
  imports: [PortalShellComponent],
  template: `<app-portal-shell portal="manager" />`,
})
export class ManagerLayoutComponent implements OnInit, OnDestroy {
  private readonly layout = inject(LayoutService);
  private readonly auth = inject(AuthService);

  ngOnInit(): void {
    const role = this.auth.currentUser()?.role;
    this.layout.setRole(role === 'caretaker' ? 'caretaker' : 'manager');
  }

  ngOnDestroy(): void {
    this.layout.setRole(null);
  }
}
