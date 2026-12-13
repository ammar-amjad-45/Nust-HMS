import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ManagedAnnouncement, SaveAnnouncementPayload } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  AnnouncementHostelOption,
  AnnouncementsManagerComponent,
} from '../../../shared/components/announcements-manager/announcements-manager.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-admin-announcements',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    AnnouncementsManagerComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="Announcements Management"
      subtitle="Publish and manage university-wide or hostel-specific announcements."
      [crumbs]="breadcrumbs"
    >
      <button actions type="button" class="btn btn-primary btn-sm" (click)="openNew()">
        <app-icon name="plus" size="sm" />
        New announcement
      </button>
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadAll()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend announcement endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <app-announcements-manager
      #manager
      [announcements]="announcements()"
      [loading]="loading()"
      [error]="error()"
      [allowScopeSelection]="true"
      [hostelOptions]="hostelOptions()"
      [saving]="saving()"
      [saveError]="saveError()"
      [saveIsPreview]="saveIsPreview()"
      (retry)="loadAll()"
      (saveRequested)="onSave($event)"
      (deleteRequested)="onDelete($event)"
    />
  `,
})
export class AdminAnnouncementsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly toast = inject(ToastService);

  private readonly managerRef = viewChild<AnnouncementsManagerComponent>('manager');

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/announcements');
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly announcements = signal<readonly ManagedAnnouncement[]>([]);
  protected readonly hostelOptions = signal<readonly AnnouncementHostelOption[]>([]);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saveIsPreview = signal(false);

  ngOnInit(): void {
    void this.loadAll();
  }

  protected openNew(): void {
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    this.managerRef()?.openCreate();
  }

  protected async loadAll(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const [annRes, hostelsRes] = await Promise.all([
      this.adminApi.getAnnouncements(),
      this.adminApi.getHostels(),
    ]);
    this.loading.set(false);

    if (hostelsRes.ok && hostelsRes.data) {
      this.hostelOptions.set(
        hostelsRes.data.map((h) => ({ id: h.id, name: h.name })),
      );
    }

    if (annRes.ok && annRes.data) {
      this.announcements.set(annRes.data);
    } else if (annRes.isPreviewUnavailable) {
      this.announcements.set([]);
    } else {
      this.error.set(annRes.error || 'Unable to load announcements.');
    }
  }

  protected async onSave(payload: SaveAnnouncementPayload): Promise<void> {
    this.saving.set(true);
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    const res = await this.adminApi.saveAnnouncement(payload);
    this.saving.set(false);
    if (res.ok) {
      this.toast.show(payload.id ? 'Announcement updated.' : 'Announcement published.', 'success');
      this.managerRef()?.closeEditor();
      await this.loadAll();
    } else {
      this.saveError.set(res.error);
      this.saveIsPreview.set(res.isPreviewUnavailable);
    }
  }

  protected async onDelete(item: ManagedAnnouncement): Promise<void> {
    const res = await this.adminApi.deleteAnnouncement(item.id);
    if (res.ok) {
      this.toast.show('Announcement deleted.', 'success');
      await this.loadAll();
    } else if (res.isPreviewUnavailable) {
      this.toast.show(res.error || 'Unavailable in Development Preview mode.', 'warning');
    } else {
      this.toast.show(res.error || 'Unable to delete announcement.', 'danger');
    }
  }
}
