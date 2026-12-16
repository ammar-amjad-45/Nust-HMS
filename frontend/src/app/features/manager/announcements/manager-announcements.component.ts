import { Component, OnInit, inject, signal, viewChild } from '@angular/core';
import {
  ManagedAnnouncement,
  SaveAnnouncementPayload,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AnnouncementsManagerComponent } from '../../../shared/components/announcements-manager/announcements-manager.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

/**
 * Manager Announcements module (`/manager/announcements`).
 * Scoped to the Manager's assigned hostel (university-wide announcements are read-only).
 */
@Component({
  selector: 'app-manager-announcements',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    AnnouncementsManagerComponent,
  ],
  template: `
    <app-page-header
      title="Announcements"
      subtitle="Publish and manage in-app announcements for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openNew()">
          <app-icon name="plus" />
          New announcement
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live announcements are not loaded in Development Preview mode. Form validation can be inspected while backend publishing remains disabled."
        />
      }

      <app-announcements-manager
        #managerCmp
        [announcements]="announcements()"
        [loading]="loading()"
        [error]="error()"
        [allowScopeSelection]="false"
        [saving]="saving()"
        [saveError]="saveError()"
        [saveIsPreview]="saveIsPreview()"
        (retry)="loadAnnouncements()"
        (saveRequested)="onSave($event)"
        (deleteRequested)="onDelete($event)"
      />
    </div>
  `,
})
export class ManagerAnnouncementsComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly toast = inject(ToastService);

  private readonly managerCmp = viewChild<AnnouncementsManagerComponent>('managerCmp');

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/announcements');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly announcements = signal<readonly ManagedAnnouncement[]>([]);

  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saveIsPreview = signal(false);

  ngOnInit(): void {
    void this.loadAnnouncements();
  }

  protected async loadAnnouncements(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getAnnouncements();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.announcements.set([]);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.announcements.set(res.data ?? []);
  }

  protected openNew(): void {
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    this.managerCmp()?.openCreate();
  }

  protected async onSave(payload: SaveAnnouncementPayload): Promise<void> {
    this.saving.set(true);
    this.saveError.set(null);
    this.saveIsPreview.set(false);

    const res = await this.managerApi.saveAnnouncement(payload);
    this.saving.set(false);

    if (res.isPreviewUnavailable) {
      this.saveIsPreview.set(true);
      this.saveError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.saveError.set(res.error);
      return;
    }
    if (res.data) {
      const saved = res.data;
      this.announcements.update((list) => {
        const exists = list.some((a) => a.id === saved.id);
        return exists ? list.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...list];
      });
    }
    this.managerCmp()?.closeEditor();
    this.toast.show('Announcement saved.', 'success');
  }

  protected async onDelete(ann: ManagedAnnouncement): Promise<void> {
    const res = await this.managerApi.deleteAnnouncement(ann.id);
    if (!res.ok) {
      this.toast.show(
        res.error || 'Unable to delete announcement.',
        res.isPreviewUnavailable ? 'warning' : 'danger',
      );
      return;
    }
    this.announcements.update((list) => list.filter((a) => a.id !== ann.id));
    this.toast.show('Announcement deleted.', 'success');
  }
}
