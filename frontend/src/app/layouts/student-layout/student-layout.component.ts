import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { LayoutService } from '../../core/services/layout.service';
import { PortalShellComponent } from '../portal-shell/portal-shell.component';

@Component({
  selector: 'app-student-layout',
  imports: [PortalShellComponent],
  template: `<app-portal-shell portal="student" />`,
})
export class StudentLayoutComponent implements OnInit, OnDestroy {
  private readonly layout = inject(LayoutService);

  ngOnInit(): void {
    this.layout.setRole('student');
  }

  ngOnDestroy(): void {
    this.layout.setRole(null);
  }
}
