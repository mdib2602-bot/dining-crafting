export type Category = string;
export type MealRole = 'main' | 'side' | 'drink' | 'extra';
export type StaffRole = 'kitchen' | 'cashier' | 'admin' | 'administration';
export type StaffDepartment = 'kitchen' | 'service' | 'management';
export type PayType = 'monthly' | 'hourly';
export type ExpenseCategory = 'rent' | 'utilities' | 'marketing' | 'maintenance' | 'cleaning' | 'other';
export type ExpenseRecurrence = 'monthly' | 'one_time';

export type PnlSettings = {
  deductKdv: boolean;
  includeWaste: boolean;
  includePayroll: boolean;
  includeOperatingExpenses: boolean;
  prorateMonthly: boolean;
  includeOpenShifts: boolean;
};

export type PayrollMember = {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  active: boolean;
  department: StaffDepartment;
  jobTitle: string;
  payType: PayType;
  monthlySalaryMinor: number;
  hourlyRateMinor: number;
  bonusMinor: number;
  bonusAppliedMinor: number;
  shiftCount: number;
  completedMinutes: number;
  openMinutes: number;
  hoursWorked: number;
  openHours: number;
  isClockedIn: boolean;
  lastClockIn: string | null;
  liveOpenWageMinor: number;
  basePayMinor: number;
  totalPayMinor: number;
};

export type PayrollSection = {
  key: StaffDepartment;
  label: string;
  subtitle: string;
  staffCount: number;
  hoursWorked: number;
  monthlySalariesMinor: number;
  hourlyWagesMinor: number;
  bonusesMinor: number;
  totalPayMinor: number;
  clockedInCount: number;
  members: PayrollMember[];
};

export type PayrollSummary = {
  totalPayrollMinor: number;
  monthlySalariesMinor: number;
  hourlyWagesMinor: number;
  liveOpenShiftWagesMinor: number;
  bonusesMinor: number;
  totalQrHours: number;
  clockedInCount: number;
  periodDays: number;
  sections: PayrollSection[];
};

export type OperatingExpense = {
  id: string;
  name: string;
  category: ExpenseCategory;
  amountMinor: number;
  appliedMinor: number;
  recurrence: ExpenseRecurrence;
  expenseDate: string;
  includeInPnl: boolean;
  notes: string;
};
export type PaymentMethod = 'cash' | 'card' | 'mobile' | 'apple_pay';
export type AddonSection = string;
export type CraftBaseType = string;
export type TaxonomyKind = 'menu_category' | 'craft_base' | 'addon_section' | 'product_type';
export type DietaryTag = 'vegetarian' | 'vegan' | 'gluten_free' | 'spicy' | 'halal' | 'contains_nuts' | 'contains_dairy';
export type CourseKind = 'immediate' | 'starter' | 'main' | 'dessert';
export type WasteCategory = 'spoiled' | 'overcooked' | 'dropped' | 'guest_return' | 'prep_trim' | 'end_of_day' | 'other';

export type WasteAuditRow = {
  id: string;
  sourceType: 'dish' | 'supply';
  itemName: string;
  unit: string;
  quantity: number;
  wasteCategory: WasteCategory;
  costMinor: number;
  reason: string;
  performedBy: string;
  createdAt: string;
  acknowledgedAt: string | null;
};

export type WasteCategorySummary = {
  category: WasteCategory;
  count: number;
  costMinor: number;
};

export type CategoryConfig = {
  id: number;
  kind: TaxonomyKind;
  key: string;
  label: string;
  slug: string;
  blurb: string;
  default_role: MealRole;
  default_category: Category;
  sort_order: number;
  active: boolean;
  deleted_at?: string | null;
};

export type MenuAddon = {
  id: number;
  name: string;
  price: number;
  calories: number;
  protein_g: number;
  fiber_g: number;
  section?: AddonSection;
  minutes?: number;
  craft_bases?: CraftBaseType[];
  sort_order?: number;
  deleted_at?: string | null;
  active?: boolean;
};
export type CompletionStatus = 'early' | 'on_time' | 'late';

export type MenuImages = {
  hero?: string;
  defaultItem?: string;
  categories?: Record<string, string>;
  items?: Record<string, string>;
};

export type MenuVariant = {
  id: number;
  item_key: string;
  category: Category;
  name: string;
  description: string;
  size: string;
  price: number;
  calories: number;
  protein_g: number;
  fiber_g: number;
  minutes: number;
  capacity: number;
  stock: number;
  meal_role: MealRole;
  craft_base?: CraftBaseType | null;
  sort_order?: number;
  deleted_at?: string | null;
  active?: boolean;
  dietary_tags?: DietaryTag[];
  name_tr?: string;
  description_tr?: string;
};

export type TableOrderItem = {
  id: number;
  name: string;
  size: string;
  quantity: number;
  unitPrice: number;
  mealGroup: string | null;
  addonsSummary?: string;
  voidedAt?: string | null;
  voidType?: 'void' | 'comp' | null;
  voidReason?: string;
};

export type TableOrder = {
  id: string;
  placed_at: string;
  estimate_minutes: number;
  started_at: string | null;
  ready_at: string | null;
  completion_status: CompletionStatus | null;
  device_id?: string;
  kitchen_note?: string;
  course?: CourseKind;
  held_until_fired?: boolean;
  fired_at?: string | null;
  items: TableOrderItem[];
};

export type TablePayment = {
  id: string;
  amount_minor: number;
  tipMinor?: number;
  method: PaymentMethod;
  created_at: string;
  status?: 'completed' | 'refunded';
  refundedAt?: string | null;
  refundReason?: string;
};

export type TaxMode = 'tax_free' | 'exclusive' | 'inclusive';

export type BillingSettings = {
  taxMode: TaxMode;
  taxLabel: string;
  taxRatePct: number;
  serviceLabel: string;
  serviceChargePct: number;
  coverFeeMinor: number;
};

export type SessionBilling = {
  subtotalMinor: number;
  taxMode: TaxMode;
  taxLabel: string;
  taxRatePct: number;
  taxMinor: number;
  serviceLabel: string;
  serviceChargePct: number;
  serviceMinor: number;
  coverFeeMinor: number;
  discountMinor: number;
  billingOverride: boolean;
};

export type IndividualBillRequest = {
  deviceId: string;
  label: string;
  amountMinor: number;
  note: string;
  createdAt: string;
  settledAt?: string | null;
};

export type ServiceRequestRow = {
  id: string;
  tableId: string;
  sessionId: string | null;
  kind: string;
  note: string;
  status: 'open' | 'resolved';
  createdAt: string;
};

export type RefundAuditRow = {
  id: string;
  sessionId: string;
  tableLabel: string;
  amountMinor: number;
  method: PaymentMethod;
  recordedBy: string;
  createdAt: string;
  refundedAt: string;
  refundedBy: string;
  refundReason: string;
};

export type PaymentBreakdownRow = {
  method: PaymentMethod;
  count: number;
  collectedMinor: number;
  tipMinor?: number;
  refundCount: number;
  refundedMinor: number;
  netMinor: number;
};

export type VoidAuditRow = {
  id: string;
  orderId: string;
  sessionId: string;
  tableLabel: string;
  itemName: string;
  portionSize: string;
  quantity: number;
  amountMinor: number;
  voidType: 'void' | 'comp';
  voidedAt: string;
  voidedBy: string;
  voidReason: string;
};

export type PeakHourRow = {
  hour: number;
  orderCount: number;
  revenueMinor: number;
};

export type DishMarginRow = {
  itemName: string;
  category: string;
  portions: number;
  revenueMinor: number;
  cogsMinor: number;
  profitMinor: number;
  marginPct: number;
};

export type CashierZReport = {
  from: string;
  to: string;
  methods: PaymentBreakdownRow[];
  totalCollectedMinor: number;
  totalTipMinor?: number;
  totalRefundedMinor: number;
  refundCount: number;
  netTotalMinor: number;
};

export type BillApprovalState = {
  requiredDevices: string[];
  deviceLabels: Record<string, string>;
  sharedApprovals: string[];
  individualRequests: IndividualBillRequest[];
};

export type AttendanceQrConfig = {
  token: string;
  rotatedAt: string;
  shiftStartTime: string;
};

export type TableState = {
  label: string;
  qrSlug: string;
  qrToken: string;
  session: string | null;
  openedAt: string | null;
  billRequestedAt: string | null;
  billRequestNote: string;
  billApproval?: BillApprovalState;
  serviceRequests?: ServiceRequestRow[];
  paymentConfirmedAt: string | null;
  applePay?: { enabled: boolean; demoSimulation: boolean };
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  billing?: SessionBilling;
  orders: TableOrder[];
  payments: TablePayment[];
};

export type CartLine = {
  key: string;
  variantId: number;
  name: string;
  size: string;
  unitPrice: number;
  calories: number;
  proteinG: number;
  fiberG: number;
  quantity: number;
  mealGroup?: string;
  addonIds?: number[];
  addonSelections?: { id: number; grams: number }[];
  addonsLabel?: string;
};

export type CashierHistoryRow = {
  sessionId: string;
  tableLabel: string;
  openedAt: string;
  closedAt: string;
  totalMinor: number;
  paidMinor: number;
};

export type StaffUser = {
  id: number;
  name: string;
  username: string;
  role: StaffRole;
};

export type KitchenOrder = {
  id: string;
  label: string;
  qr_slug: string;
  placed_at: string;
  estimate_minutes: number;
  started_at: string | null;
  ready_at: string | null;
  completion_status: CompletionStatus | null;
  kitchen_note?: string;
  course?: CourseKind;
  held_until_fired?: boolean;
  fired_at?: string | null;
  items: {
    id?: string;
    name: string;
    size: string;
    quantity: number;
    mealGroup: string | null;
    addonsSummary?: string;
    durationMinutes?: number | null;
    capacity?: number | null;
    craftBase?: CraftBaseType | null;
    stock: number | null;
    voidedAt?: string | null;
    voidType?: 'void' | 'comp' | null;
    voidReason?: string;
  }[];
};

export type CashierTable = {
  id: string;
  label: string;
  qrSlug: string;
  currentQrToken: string;
  assignedParty: string;
  qrRotatedAt: string;
  session: string | null;
  openedAt: string | null;
  billRequestedAt: string | null;
  billRequestNote: string;
  billApproval?: BillApprovalState;
  serviceRequests?: ServiceRequestRow[];
  paymentConfirmedAt: string | null;
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  billing?: SessionBilling | null;
  totalOrders: number;
  openOrders: number;
  heldOrders?: number;
  items: {
    id?: string;
    orderId: string;
    name: string;
    size: string;
    quantity: number;
    unitPriceMinor: number;
    mealGroup: string | null;
    ready: boolean;
    course?: CourseKind;
    heldUntilFired?: boolean;
    voidedAt?: string | null;
    voidType?: 'void' | 'comp' | null;
    voidReason?: string;
  }[];
  payments: {
    id: string;
    amountMinor: number;
    tipMinor?: number;
    method: PaymentMethod;
    note: string;
    recordedBy: string;
    createdAt: string;
    status?: 'completed' | 'refunded';
    refundedAt?: string | null;
    refundedBy?: string | null;
    refundReason?: string;
  }[];
};

export type WaitlistEntry = {
  id: string;
  partyName: string;
  partySize: number;
  status: string;
  tableLabel: string | null;
  createdAt: string;
};

export type AdminTable = {
  id: string;
  label: string;
  qr_slug: string;
  current_qr_token: string;
  qr_rotated_at: string;
  active: boolean;
};

export type AdminStaffAccount = {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  active: boolean;
  created_at: string;
  department?: StaffDepartment;
  job_title?: string;
  pay_type?: PayType;
  monthly_salary_minor?: number;
  hourly_rate_minor?: number;
  bonus_minor?: number;
};

export type ArchivedStaffAccount = {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  deleted_at: string;
  created_at: string;
};

export type AdminOverview = {
  menu: MenuVariant[];
  archivedMenu?: MenuVariant[];
  tables: AdminTable[];
  staff: AdminStaffAccount[];
  archivedStaff?: ArchivedStaffAccount[];
  addons?: MenuAddon[];
  archivedAddons?: MenuAddon[];
  categories?: CategoryConfig[];
  archivedCategories?: CategoryConfig[];
  orderCounts?: Record<string, number>;
  images?: MenuImages;
  topDishKeys?: string[];
};

export type InventoryItem = {
  id: string;
  name: string;
  sku: string;
  product_type: string;
  unit: string;
  storage_quantity: number;
  reorder_level: number;
  unit_cost_minor?: number;
  variant_id: number | null;
  kitchen_stock: number | null;
  category: Category | null;
  size: string | null;
  deleted_at?: string | null;
  updated_at: string;
};

export type StockMovement = {
  id: string;
  movement_type: 'restock' | 'transfer_to_kitchen' | 'order_deduction' | 'adjustment' | 'waste';
  storage_delta: number;
  kitchen_delta: number;
  reason: string;
  performed_by: string;
  created_at: string;
  item_name: string;
  unit?: string | null;
  acknowledged_at?: string | null;
};

export type KitchenSupply = {
  id: string;
  name: string;
  sku: string;
  product_type: string;
  unit: string;
  storage_quantity: number;
  reorder_level: number;
  updated_at: string;
};

export type KitchenSupplyTake = {
  id: string;
  inventory_item_id: string;
  item_name: string;
  unit: string;
  quantity_taken: number;
  reason: string;
  performed_by: string;
  created_at: string;
  acknowledged_at: string | null;
};

export type KitchenSuppliesOverview = {
  supplies: KitchenSupply[];
  recentTakes: KitchenSupplyTake[];
};

export type KitchenStockAlert = {
  id: string;
  item_name: string;
  unit: string;
  quantity_taken: number;
  remaining_quantity: number | null;
  low_stock: boolean;
  reason: string;
  performed_by: string;
  created_at: string;
};

export type ConsumptionRow = {
  id: number;
  name: string;
  size: string;
  category: Category;
  kitchen_stock: number;
  portions_ordered: number;
  revenue_minor: number;
  early_count: number;
  on_time_count: number;
  late_count: number;
  last_ordered_at: string | null;
};

export type ConsumptionLogRow = {
  id: string;
  order_id: string;
  table_label: string;
  placed_at: string;
  ready_at: string | null;
  completion_status: CompletionStatus | null;
  category: Category;
  item_name: string;
  portion_size: string;
  quantity: number;
  line_total_minor: number;
  addons_summary: string;
};

export type AttendanceRow = {
  id: string;
  staff_id: string;
  staff_name: string;
  username: string;
  role: StaffRole;
  shift_date: string;
  clock_in: string;
  clock_out: string | null;
  status: 'present' | 'late' | 'off_duty';
  notes: string;
};

export type AvailabilityVariant = {
  id: number;
  item_key: string;
  category: Category;
  name: string;
  size: string;
  stock: number;
  meal_role: MealRole;
  craft_base?: CraftBaseType | null;
  active: boolean;
};

export type AvailabilityAddon = {
  id: number;
  name: string;
  section?: AddonSection;
  craft_bases?: CraftBaseType[];
  active: boolean;
};

export type AvailabilityOverview = {
  variants: AvailabilityVariant[];
  addons: AvailabilityAddon[];
};

export type ReviewRow = {
  id: string;
  rating: number;
  food_rating: number;
  service_rating: number;
  comment: string;
  status: 'new' | 'reviewed' | 'archived';
  created_at: string;
  table_label: string | null;
};

export type AdministrationOverview = {
  inventory: InventoryItem[];
  archivedInventory?: InventoryItem[];
  productTypes?: CategoryConfig[];
  archivedProductTypes?: CategoryConfig[];
  movements: StockMovement[];
  kitchenAlerts?: KitchenStockAlert[];
  consumption: ConsumptionRow[];
  consumptionLog?: ConsumptionLogRow[];
  summary: {
    totalOrders: number;
    collectedMinor: number;
    billedMinor: number;
  };
  orderHistory: {
    sessionId: string;
    tableLabel: string;
    openedAt: string;
    closedAt: string;
    orderCount: number;
    subtotalMinor?: number;
    taxMinor?: number;
    serviceMinor?: number;
    taxMode?: TaxMode;
    taxLabel?: string;
    taxRatePct?: number;
    totalMinor: number;
    paidMinor: number;
    refundedMinor?: number;
    refundCount?: number;
    voidedMinor?: number;
    voidCount?: number;
  }[];
  profitAndLoss: {
    revenueMinor: number;
    tipsMinor?: number;
    refundedMinor?: number;
    refundCount?: number;
    voidedMinor?: number;
    compedMinor?: number;
    voidCount?: number;
    billedMinor?: number;
    taxCollectedMinor?: number;
    serviceCollectedMinor?: number;
    netRevenueMinor?: number;
    cogsMinor: number;
    wasteCostMinor: number;
    grossProfitMinor: number;
    grossMarginPct: number;
    payrollMinor?: number;
    monthlySalariesMinor?: number;
    hourlyWagesMinor?: number;
    liveOpenShiftWagesMinor?: number;
    bonusesMinor?: number;
    totalQrHours?: number;
    operatingExpensesMinor?: number;
    appliedPayrollMinor?: number;
    appliedOperatingExpensesMinor?: number;
    totalExpensesMinor?: number;
    netProfitMinor?: number;
    netMarginPct?: number;
    foodCostPct?: number;
    laborCostPct?: number;
    periodDays?: number;
  };
  pnlSettings?: PnlSettings;
  payroll?: PayrollSummary;
  operatingExpenses?: OperatingExpense[];
  refunds?: RefundAuditRow[];
  voids?: VoidAuditRow[];
  wasteAlerts?: WasteAuditRow[];
  wasteLog?: WasteAuditRow[];
  wasteByCategory?: WasteCategorySummary[];
  peakHours?: PeakHourRow[];
  dishMargins?: DishMarginRow[];
  paymentBreakdown?: PaymentBreakdownRow[];
  attendanceQr?: AttendanceQrConfig;
  billingSettings?: BillingSettings;
  openSessions?: {
    sessionId: string;
    tableLabel: string;
    openedAt: string;
    paymentConfirmedAt: string | null;
    totalMinor: number;
    paidMinor: number;
    balanceMinor: number;
    billing: SessionBilling;
  }[];
  attendance: AttendanceRow[];
  staff: {
    id: string;
    name: string;
    username: string;
    role: StaffRole;
    active: boolean;
    department?: StaffDepartment;
    job_title?: string;
    pay_type?: PayType;
    monthly_salary_minor?: number;
    hourly_rate_minor?: number;
    bonus_minor?: number;
  }[];
  reviews: ReviewRow[];
};

export type RecipeDish = {
  id: number;
  item_key: string;
  category: string;
  name: string;
  size: string;
  price?: number;
  craft_base: string | null;
  active: boolean;
};

export type RecipeAddon = {
  id: number;
  name: string;
  section: string;
  price?: number;
  active: boolean;
  servingGrams: number;
};

export type RecipeSupply = {
  id: string;
  name: string;
  sku: string;
  product_type: string;
  unit: string;
  storage_quantity: number;
  reorder_level: number;
  unit_cost_minor?: number;
};

export type RecipeLine = {
  id: string;
  variantId: number | null;
  addonId: number | null;
  inventoryItemId: string;
  supplyName: string;
  unit: string;
  quantity: number;
  archived: boolean;
};

export type RecipeOverview = {
  dishes: RecipeDish[];
  addons: RecipeAddon[];
  supplies: RecipeSupply[];
  lines: RecipeLine[];
  categories?: { key: string; label: string }[];
  craftStyles?: { key: string; label: string }[];
  addonSections?: { key: string; label: string }[];
};

export type SessionBillItem = {
  id: string;
  name: string;
  portionSize: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  mealGroup: string;
  addonsSummary: string | null;
  voidedAt?: string | null;
  voidedBy?: string | null;
  voidType?: 'void' | 'comp' | null;
  voidReason?: string;
};

export type SessionBillOrder = {
  id: string;
  placedAt: string;
  estimateMinutes: number;
  startedAt: string | null;
  readyAt: string | null;
  completionStatus: string | null;
  kitchenNote?: string;
  course?: CourseKind;
  heldUntilFired?: boolean;
  firedAt?: string | null;
  orderTotalMinor: number;
  items: SessionBillItem[];
};

export type SessionBillPayment = {
  id: string;
  amountMinor: number;
  tipMinor?: number;
  method: PaymentMethod;
  note: string | null;
  recordedBy: string;
  createdAt: string;
  status?: 'completed' | 'refunded';
  refundedAt?: string | null;
  refundedBy?: string | null;
  refundReason?: string;
};

export type SessionBillDetails = {
  sessionId: string;
  tableLabel: string;
  openedAt: string;
  closedAt: string | null;
  totalMinor: number;
  paidMinor: number;
  totalTipMinor?: number;
  balanceMinor: number;
  billing?: SessionBilling;
  orders: SessionBillOrder[];
  payments: SessionBillPayment[];
};
