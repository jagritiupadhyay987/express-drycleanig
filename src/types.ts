export type ServiceType = 'dry_clean' | 'wash' | 'press';
export type DiscountType = 'percent' | 'amount';
export type PaymentStatus = 'paid' | 'unpaid' | 'partial';
export type OrderStatus = 'pending' | 'processing' | 'ready' | 'delivered' | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank';
export type AccountStatus = 'active' | 'pending' | 'disabled';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: 'owner' | 'staff';
  status: AccountStatus;
  isActive: boolean;
  createdAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  address: string;
  notes: string;
  billCount: number;
  totalSpent: number;
  totalDue: number;
  lastBillDate: string | null;
  createdAt: string;
}

export interface GarmentRate {
  id: string;
  name: string;
  category: 'Everyday' | 'Formal' | 'Ethnic' | 'Winter' | 'Home' | 'Other';
  rateDryClean: number;
  rateWash: number;
  ratePress: number;
  isActive: boolean;
  updatedAt: string;
}

export interface BillItem {
  id?: string;
  serialNo: number;
  garmentName: string;
  serviceType: ServiceType;
  quantity: number;
  rate: number;
  amount: number;
}

export interface PaymentRecord {
  id: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  recordedByName: string;
  recordedAt: string;
}

export interface BillSummary {
  id: string;
  billNumber: number;
  customerId: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  billDate: string;
  deliveryDate: string;
  deliverySlot: string;
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  notes: string;
  itemCount: number;
  createdByName: string;
  createdAt: string;
}

export interface BillDetail extends BillSummary {
  items: BillItem[];
  payments: PaymentRecord[];
}

export interface DashboardData {
  today: string;
  nextBillNumber: number;
  dailySales: number;
  dailyCollected: number;
  dailyBills: number;
  monthlyRevenue: number;
  monthlyCollected: number;
  monthlyBills: number;
  openOrders: number;
  statusBreakdown: {
    pending: number;
    processing: number;
    ready: number;
    dueToday: number;
  };
  moneyDue: number;
  unpaidBillsCount: number;
  sevenDaySales: Array<{ date: string; label: string; sales: number; count: number }>;
  recentBills: BillSummary[];
  deliveryQueue: BillSummary[];
}

export type AppPage = 'dashboard' | 'new-bill' | 'bills' | 'customers' | 'rates' | 'staff';

export const BUSINESS_INFO = {
  name: 'New Express Dry Cleaning',
  address: 'Shop No. 10, South City-I, Main Market, Gurugram (Haryana)',
  phones: ['9999475276', '9871155291'],
  tagline: 'Free pick-up and delivery.',
};

export const OWNER_EMAIL = 'jagritiupadhyay987@gmail.com';
