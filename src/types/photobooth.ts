export type PhotoStatusType =
  | "MENUNGGU_TWIBBON"
  | "SIAP_CETAK"
  | "SELESAI_CETAK";

export interface TwibbonSessionDto {
  id: string;
  code: string;
  name: string;
  shortLabel: string;
  timeRange: string;
  framePreset: string;
  frameUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  _count?: {
    photos: number;
  };
}

export interface PhotoDto {
  id: string;
  slug?: string | null;
  queueCode: string;
  queueNumber: number;
  rawUrl: string;
  rawPublicId: string;
  twibbonUrl: string | null;
  twibbonPublicId: string | null;
  status: PhotoStatusType;
  isPublished: boolean;
  participantName: string | null;
  parentWhatsapp: string | null;
  capturedBy: string | null;
  deviceLabel: string | null;
  width: number;
  height: number;
  fileSizeBytes: number;
  sessionId: string;
  session: {
    id: string;
    code: string;
    name: string;
    shortLabel: string;
    timeRange: string;
    framePreset: string;
    frameUrl: string | null;
  };
  capturedAt: string;
  twibbonAppliedAt: string | null;
  printedAt: string | null;
  isPickedUp: boolean;
  pickedUpAt: string | null;
  likeCount?: number;
  commentCount?: number;
  likedByMe?: boolean;
  comments?: PhotoCommentDto[];
  createdAt: string;
}

export interface VisitorDto {
  id: string;
  email: string;
  name: string;
}

export interface PhotoCommentDto {
  id: string;
  content: string;
  visitorName: string;
  visitorEmail?: string;
  ipAddress?: string;
  isMine: boolean;
  canDelete: boolean;
  canDeleteByAdmin?: boolean;
  deleteExpiresAt?: string | null;
  createdAt: string;
}

export interface PhotoCounts {
  MENUNGGU_TWIBBON: number;
  SIAP_CETAK: number;
  SELESAI_CETAK: number;
  TOTAL: number;
}
