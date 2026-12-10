export type Site = { id: string; code: string; name: string; address: string | null };
export type Location = { id: string; site_id: string; name: string };
export type Category = { id: string; parent_id: string | null; name: string; sort_order: number };

export type Item = {
  id: string;
  ref: string | null;
  name: string;
  brand: string | null;
  category_id: string | null;
  daily_rate: number;
  purchase_price: number | null;
  serialized: boolean;
  notes: string | null;
  archived: boolean;
};

export type DeviceStatus = "ok" | "maintenance" | "hs" | "lost" | "sold";
export type Device = {
  id: string;
  item_id: string;
  serial_number: string;
  barcode: string | null;
  site_id: string;
  location_id: string | null;
  status: DeviceStatus;
  purchase_date: string | null;
  purchase_price: number | null;
  notes: string | null;
};

export type Client = { id: string; name: string; contact: string | null; email: string | null; phone: string | null; address: string | null };

export type Project = {
  id: string;
  number: string;
  name: string;
  client_id: string | null;
  notes: string | null;
  archived: boolean;
  created_at: string;
  clients?: { name: string } | null;
};

export type JobStatus = "draft" | "option" | "confirmed" | "out" | "returned" | "closed" | "cancelled";
export type Job = {
  id: string;
  project_id: string;
  number: string;
  name: string;
  site_id: string;
  starts_at: string;
  ends_at: string;
  status: JobStatus;
  tests_start?: string | null;
  tests_end?: string | null;
  shoot_start?: string | null;
  shoot_end?: string | null;
  shoot_days?: number | null; // jours de tournage facturés (null = d'après les dates)
  return_at?: string | null;
  notes: string | null;
  projects?: { name: string; number: string; clients?: { name: string } | null } | null;
};

export type JobGroup = { id: string; job_id: string; name: string; discount_pct: number; sort_order: number; created_at: string };

export type JobLine = {
  id: string;
  job_id: string;
  item_id: string | null; // null = ligne libre (texte tapé, hors inventaire)
  custom_name: string | null;
  anchor_line_id?: string | null; // ligne libre : affichée juste sous cette ligne
  group_id?: string | null;
  group?: Pick<JobGroup, "name" | "discount_pct" | "sort_order" | "created_at"> | null;
  parent_line_id: string | null;
  quantity: number;
  group_label: string | null;
  sort_order: number;
  unit_price: number | null;
  discount_pct: number;
  is_free: boolean;
  comment: string | null;
  active_from?: string | null; // arrivé par échange en cours de job
  returned_at?: string | null; // retour partiel
  items?: Pick<Item, "name" | "daily_rate" | "serialized" | "ref" | "category_id"> | null;
};

export type ReservationState = "reserved" | "out" | "returned" | "cancelled";
export type Reservation = {
  id: string;
  job_id: string;
  job_line_id: string | null;
  device_id: string;
  state: ReservationState;
  out_at: string | null;
  returned_at: string | null;
  starts_late?: string | null;
  ends_early?: string | null;
  devices?: { serial_number: string; item_id: string } | null;
};

export type Quote = {
  id: string;
  job_id: string;
  label: string;
  billable_days: number;
  show_unit_price: boolean;
  show_accessories: boolean;
  insurance_pct: number;
  discount_pct: number;
  fixed_total: number | null;
  vat_pct: number;
  notes: string | null;
  status: "draft" | "sent" | "accepted" | "refused";
};

export type DeviceAvailability = {
  device_id: string;
  serial_number: string;
  barcode: string | null;
  status: DeviceStatus;
  location_name: string | null;
  available: boolean;
  conflict_job_id: string | null;
  conflict_job_number: string | null;
  conflict_job_name: string | null;
};

export type InventoryRow = {
  item_id: string;
  name: string;
  ref: string | null;
  brand: string | null;
  category_id: string | null;
  daily_rate: number;
  purchase_price: number | null;
  serialized: boolean;
  site_id: string;
  total: number;
  out_count: number;
  maintenance_count: number;
  hs_count: number;
  in_stock: number;
};
