import {
  AnnouncementPriority,
  AnnouncementScope,
} from '../../common/constants/enums';
import { Announcement } from '../entities/announcement.entity';

export interface AnnouncementResponseDto {
  id: string;
  title: string;
  body: string;
  scope: AnnouncementScope;
  hostel: {
    id: string;
    name: string;
    code: string;
  } | null;
  priority: AnnouncementPriority;
  isActive: boolean;
  publishedAt: string;
  expiresAt: string | null;
  publishedBy: {
    id: string;
    fullName: string;
    identifier: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export function toAnnouncementResponseDto(
  ann: Announcement,
): AnnouncementResponseDto {
  return {
    id: ann.id,
    title: ann.title,
    body: ann.body,
    scope: ann.scope,
    hostel: ann.hostel
      ? {
          id: ann.hostel.id,
          name: ann.hostel.name,
          code: ann.hostel.code,
        }
      : null,
    priority: ann.priority,
    isActive: ann.isActive,
    publishedAt: ann.publishedAt.toISOString(),
    expiresAt: ann.expiresAt ? ann.expiresAt.toISOString() : null,
    publishedBy: ann.publishedByUser
      ? {
          id: ann.publishedByUser.id,
          fullName: ann.publishedByUser.fullName,
          identifier: ann.publishedByUser.identifier,
        }
      : null,
    createdAt: ann.createdAt.toISOString(),
    updatedAt: ann.updatedAt.toISOString(),
  };
}
