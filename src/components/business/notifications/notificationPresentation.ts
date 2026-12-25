import {
  BellIcon,
  ChatIcon,
  CheckCircleIcon,
  ClipboardIcon,
  CloseCircleIcon,
  WarningIcon,
} from "@/components/icons/solar";

export function getNotificationIcon(type: string) {
  switch (type) {
    case "BOOKING_CREATED":
    case "BOOKING_REQUEST":
      return ClipboardIcon;
    case "DIRECT_THREAD_CREATED":
    case "DIRECT_NEW_MESSAGE":
    case "DIRECT_CLIENT_WAITING":
    case "DIRECT_COMPLAINT_RESOLVED":
      return ChatIcon;
    case "PLACE_APPROVED":
    case "CONTENT_PUBLISHED":
      return CheckCircleIcon;
    case "PLACE_NEEDS_CHANGES":
    case "PLACE_IMPROVEMENT_REQUESTED":
    case "BUSINESS_ACTION_REQUIRED":
      return WarningIcon;
    case "PLACE_REJECTED":
    case "CONTENT_REJECTED":
      return CloseCircleIcon;
    default:
      return BellIcon;
  }
}
