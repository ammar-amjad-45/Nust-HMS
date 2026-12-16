import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LayoutService } from './core/services/layout.service';
import { ConfirmDialogHostComponent } from './shared/components/confirm-dialog-host/confirm-dialog-host.component';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastContainerComponent, ConfirmDialogHostComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  // Instantiating LayoutService at root activates responsive body classes globally.
  protected readonly layout = inject(LayoutService);
}
