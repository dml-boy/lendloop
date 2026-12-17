export type AppRole = "admin" | "user";
export type ToolCategory =
  | "Power Tools"
  | "Gardening"
  | "Kitchen"
  | "Camping"
  | "Auto & Bike";
export type ToolCondition = "Like New" | "Good" | "Well Used";
export type ToolStatus = "available" | "borrowed" | "paused";
export type RequestStatus = "pending" | "approved" | "declined" | "returned" | "overdue";

export interface NeighborProfile {
  id: string;
  displayName: string;
  role: AppRole;
  neighborhoodZone: string;
}

export interface ToolItem {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  category: ToolCategory;
  condition: ToolCondition;
  depositNote: string;
  status: ToolStatus;
  pickupZone: string;
  createdAt: string;
}

export interface BorrowRequestItem {
  id: string;
  toolId: string;
  toolTitle: string;
  borrowerId: string;
  borrowerName: string;
  ownerId: string;
  ownerName: string;
  startDate: string;
  dueDate: string;
  status: RequestStatus;
  note: string;
  overdueReminderSentAt?: string;
  notificationDeliveredAt?: string;
  createdAt: string;
}

export interface WebhookLogItem {
  idempotencyKey: string;
  workflowName: string;
  requestId: string;
  status: "processed" | "duplicate_ignored";
  signatureValid: boolean;
  processedAt: string;
}

export const PREVIEW_PROFILES: Record<AppRole, NeighborProfile> = {
  user: {
    id: "usr_ada",
    displayName: "Adaeze O. (Neighbor)",
    role: "user",
    neighborhoodZone: "Oakwood North · Zone A",
  },
  admin: {
    id: "usr_mubarak",
    displayName: "Mubarak A. (Community Admin)",
    role: "admin",
    neighborhoodZone: "Oakwood Central · Moderator",
  },
};

export const INITIAL_TOOLS: ToolItem[] = [
  {
    id: "tool_drill_01",
    ownerId: "usr_mubarak",
    ownerName: "Mubarak A.",
    title: "DeWalt 20V Brushless Hammer Drill + Masonry Bit Set",
    category: "Power Tools",
    condition: "Like New",
    depositNote: "No cash deposit — neighbor ID check at porch pickup",
    status: "available",
    pickupZone: "Oakwood Central · Zone A",
    createdAt: "2026-12-10",
  },
  {
    id: "tool_washer_02",
    ownerId: "usr_tunde",
    ownerName: "Tunde B.",
    title: "Karcher K4 Pressure Washer (Patio & Driveway)",
    category: "Gardening",
    condition: "Good",
    depositNote: "Return with nozzle attachment rinsed clean",
    status: "available",
    pickupZone: "Maple Court · Zone B",
    createdAt: "2026-12-11",
  },
  {
    id: "tool_mixer_03",
    ownerId: "usr_claire",
    ownerName: "Claire M.",
    title: "KitchenAid Artisan 5-Quart Stand Mixer + Dough Hook",
    category: "Kitchen",
    condition: "Like New",
    depositNote: "Great for weekend baking projects",
    status: "borrowed",
    pickupZone: "Pineview East · Zone C",
    createdAt: "2026-12-08",
  },
  {
    id: "tool_tent_04",
    ownerId: "usr_mubarak",
    ownerName: "Mubarak A.",
    title: "4-Person Waterproof Dome Tent + 2 Insulated Sleeping Pads",
    category: "Camping",
    condition: "Good",
    depositNote: "Please air-dry flysheet before return",
    status: "available",
    pickupZone: "Oakwood Central · Zone A",
    createdAt: "2026-12-12",
  },
  {
    id: "tool_obd_05",
    ownerId: "usr_ada",
    ownerName: "Adaeze O.",
    title: "Torque Wrench + Bluetooth OBD-II Diagnostic Scanner",
    category: "Auto & Bike",
    condition: "Like New",
    depositNote: "Includes 1/2-inch drive socket rail",
    status: "available",
    pickupZone: "Oakwood North · Zone A",
    createdAt: "2026-12-14",
  },
  {
    id: "tool_saw_06",
    ownerId: "usr_tunde",
    ownerName: "Tunde B.",
    title: "Makita 10-Inch Sliding Compound Miter Saw",
    category: "Power Tools",
    condition: "Well Used",
    depositNote: "Safety goggles included in carry bag",
    status: "paused",
    pickupZone: "Maple Court · Zone B",
    createdAt: "2026-12-05",
  },
];

export const INITIAL_REQUESTS: BorrowRequestItem[] = [
  {
    id: "req_101",
    toolId: "tool_mixer_03",
    toolTitle: "KitchenAid Artisan 5-Quart Stand Mixer + Dough Hook",
    borrowerId: "usr_ada",
    borrowerName: "Adaeze O.",
    ownerId: "usr_claire",
    ownerName: "Claire M.",
    startDate: "2026-12-12",
    dueDate: "2026-12-15",
    status: "overdue",
    note: "Making sourdough loaves for Sunday family dinner!",
    overdueReminderSentAt: "2026-12-16 09:00 UTC",
    notificationDeliveredAt: "2026-12-12 11:04 UTC",
    createdAt: "2026-12-11",
  },
  {
    id: "req_102",
    toolId: "tool_drill_01",
    toolTitle: "DeWalt 20V Brushless Hammer Drill + Masonry Bit Set",
    borrowerId: "usr_ada",
    borrowerName: "Adaeze O.",
    ownerId: "usr_mubarak",
    ownerName: "Mubarak A.",
    startDate: "2026-12-18",
    dueDate: "2026-12-20",
    status: "pending",
    note: "Mounting two bookshelf brackets Saturday morning.",
    notificationDeliveredAt: "2026-12-17 18:22 UTC",
    createdAt: "2026-12-17",
  },
];

export const INITIAL_WEBHOOK_LOGS: WebhookLogItem[] = [
  {
    idempotencyKey: "01-borrow-notification:req_102",
    workflowName: "01-borrow-request-notification",
    requestId: "req_102",
    status: "processed",
    signatureValid: true,
    processedAt: "2026-12-17 18:22:14 UTC",
  },
  {
    idempotencyKey: "02-daily-overdue:req_101:2026-12-16",
    workflowName: "02-daily-overdue-reminders",
    requestId: "req_101",
    status: "processed",
    signatureValid: true,
    processedAt: "2026-12-16 09:00:08 UTC",
  },
];
