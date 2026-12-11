import { rng } from "@/lib/seed-rng";
import { todayWIBUtc } from "@/lib/wib";
export type Channel = "whatsapp";
export type LabelColor = "indigo" | "pink" | "emerald" | "amber" | "sky" | "violet" | "slate";

export const LIFECYCLE_STAGES = [
  "New Lead",
  "Contacted",
  "Qualified",
  "Pending Payment",
  "Customer",
  "Lost",
  "No Reply",
] as const;
export type LifecycleStage = string;

export const STAGE_COLORS: Record<string, { bar: string; dot: string; badge: string }> = {
  "New Lead": {
    bar: "bg-orange-500",
    dot: "bg-orange-500",
    badge: "border-orange-500/30 bg-orange-500/10 text-orange-300",
  },
  Contacted: {
    bar: "bg-blue-500",
    dot: "bg-blue-500",
    badge: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  },
  Qualified: {
    bar: "bg-purple-500",
    dot: "bg-purple-500",
    badge: "border-purple-500/30 bg-purple-500/10 text-purple-300",
  },
  "Pending Payment": {
    bar: "bg-yellow-500",
    dot: "bg-yellow-500",
    badge: "border-yellow-500/30 bg-yellow-500/10 text-yellow-300",
  },
  Customer: {
    bar: "bg-green-500",
    dot: "bg-green-500",
    badge: "border-green-500/30 bg-green-500/10 text-green-300",
  },
  Lost: {
    bar: "bg-red-500",
    dot: "bg-red-500",
    badge: "border-red-500/30 bg-red-500/10 text-red-300",
  },
  "No Reply": {
    bar: "bg-gray-500",
    dot: "bg-gray-500",
    badge: "border-gray-500/30 bg-gray-500/10 text-gray-300",
  },
};

export type ContactLabel = {
  id: string;
  name: string;
  color: LabelColor;
};

export type ContactList = {
  id: string;
  name: string;
  description?: string;
};

export type Contact = {
  id: string;
  name: string;
  phone: string;
  email?: string;
  instagram?: string;
  channel: Channel;
  labelIds: string[];
  listIds: string[];
  brandIds: string[];
  lastInteraction: string;
  status: "Active" | "Inactive" | "Blocked";
  avatar: string;
  gender?: "Female" | "Male" | "Other";
  ownerId?: string;
  lifecycleStage?: string;
  stageEnteredAt?: string;
  customFields?: Record<string, unknown>;
  deleted?: boolean;
  deletedAt?: string;
  pointBalance?: number;
  /** When the customer joined — drives their referral code. */
  joinedAt?: string;
  /** Permanent referral code, issued once at join: initials + join month/year
   * (e.g. PUAN0724). Customers only — BAs don't refer. */
  referralCode?: string;
};

const avatars = [
  "PA",
  "BP",
  "SR",
  "DL",
  "RM",
  "IP",
  "AS",
  "MK",
  "CH",
  "RW",
  "BH",
  "NS",
  "AF",
  "YP",
  "TH",
  "LW",
  "GS",
  "NK",
  "FR",
  "ZA",
  "MR",
  "DP",
  "HS",
  "IA",
  "WS",
  "KN",
  "SB",
  "RP",
  "OL",
  "EM",
  "MH",
  "FA",
  "NP",
  "BR",
  "CS",
  "AW",
  "FN",
  "DK",
  "SO",
  "RP",
  "GP",
];

/**
 * The labels a counter team actually builds up.
 *
 * Five was not a workspace, it was a placeholder: a rail that pages ten at
 * a time never filled one page, so the control it carries could not be seen
 * doing anything. These are the distinctions this business really draws —
 * who buys what, who is owed something, who has gone quiet — so the rail
 * reads as a year of someone's work rather than a seed.
 */
export const initialLabels: ContactLabel[] = [
  { id: "lb-vip", name: "VIP Customer", color: "amber" },
  { id: "lb-beauty-club", name: "Beauty Club", color: "pink" },
  { id: "lb-reseller", name: "Reseller", color: "indigo" },
  { id: "lb-ba", name: "Beauty Advisor", color: "violet" },
  { id: "lb-team", name: "Internal Team", color: "slate" },
  { id: "lb-first-order", name: "First Order", color: "emerald" },
  { id: "lb-repeat", name: "Repeat Buyer", color: "sky" },
  { id: "lb-gift", name: "Gifting", color: "pink" },
  { id: "lb-skincare", name: "Skincare Focus", color: "emerald" },
  { id: "lb-fragrance", name: "Fragrance Focus", color: "violet" },
  { id: "lb-waiting-stock", name: "Waiting on Stock", color: "amber" },
  { id: "lb-refund", name: "Refund in Progress", color: "indigo" },
  { id: "lb-dormant", name: "Dormant", color: "slate" },
];

export const initialLists: ContactList[] = [
  { id: "ls-vip", name: "VIP Customers", description: "Top loyalty tier members" },
  { id: "ls-jakarta", name: "Jakarta Customers", description: "Tunjungan Plaza & PIM stores" },
  { id: "ls-bandung", name: "Bandung Customers", description: "Paris van Java & TSM stores" },
  { id: "ls-launch", name: "Product Launch Audience", description: "Opted-in to new SKU launches" },
  { id: "ls-community", name: "Aroma Beauty Club", description: "WhatsApp loyalty community" },
  { id: "ls-surabaya", name: "Surabaya Customers", description: "Galaxy Mall & Pakuwon stores" },
  { id: "ls-lapsed", name: "Lapsed 90 Days", description: "No ARMA order in the last quarter" },
  { id: "ls-highspend", name: "High Spenders", description: "Above Rp5jt lifetime basket" },
  {
    id: "ls-tips",
    name: "Beauty Tips Subscribers",
    description: "Opted in to the weekly WhatsApp tips broadcast",
  },
];

/** A join date exactly N days before today. The newest customers and the two
 * newest Beauty Advisors below exist to show the New Member window working, so
 * their ages are counted from today rather than written down — a fixed date would walk out of the window
 * the day after it was authored, and the example would quietly stop being one. */
function joinedDaysAgo(days: number): string {
  // Midnight of that day, so the running count lands on exactly `days` at any
  // hour: an afternoon offset would floor to one less for most of the day.
  return new Date(todayWIBUtc() - days * 86_400_000).toISOString();
}

export const contacts: Contact[] = [
  // ── Customer Contacts ──────────────────────────────────────────────
  {
    id: "c1",
    name: "Putri Anggraini",
    phone: "+62 812 3456 7890",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-vip", "lb-beauty-club", "lb-repeat"],
    listIds: ["ls-vip", "ls-launch", "ls-surabaya"],
    brandIds: ["brand-sisley", "brand-dg", "brand-ct"],
    lastInteraction: "2m ago",
    status: "Active",
    avatar: avatars[0],
    ownerId: "arma",
    pointBalance: 4820,
    joinedAt: "2024-07-03T09:00:00Z",
    referralCode: "PUAN0724",
  },
  {
    id: "c2",
    name: "Bagus Pratama",
    phone: "+62 813 2244 5566",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-reseller", "lb-waiting-stock"],
    listIds: ["ls-launch", "ls-highspend"],
    brandIds: ["brand-rimmel"],
    lastInteraction: "11m ago",
    status: "Active",
    avatar: avatars[1],
    ownerId: "arma",
    pointBalance: 1250,
    joinedAt: "2024-03-08T09:00:00Z",
    referralCode: "BAPR0324",
  },
  {
    id: "c3",
    name: "Siti Rahmawati",
    phone: "+62 821 9988 7766",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-vip", "lb-dormant"],
    listIds: ["ls-vip", "ls-jakarta", "ls-tips"],
    brandIds: ["brand-sisley", "brand-nars"],
    lastInteraction: "32m ago",
    status: "Active",
    avatar: avatars[2],
    ownerId: "arma",
    pointBalance: 3670,
    joinedAt: "2025-01-13T09:00:00Z",
    referralCode: "SIRA0125",
  },
  {
    id: "c5",
    name: "Rizky Maulana",
    phone: "+62 822 3344 7788",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-first-order"],
    listIds: ["ls-community", "ls-lapsed"],
    brandIds: ["brand-bm"],
    lastInteraction: "2h ago",
    status: "Active",
    avatar: avatars[4],
    ownerId: "arma",
    pointBalance: 580,
    joinedAt: "2025-10-18T09:00:00Z",
    referralCode: "RIMA1025",
  },
  {
    id: "c6",
    name: "Indah Permata",
    phone: "+62 815 7788 9900",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-vip"],
    listIds: ["ls-vip", "ls-community"],
    brandIds: ["brand-dg", "brand-sisley", "brand-ct"],
    lastInteraction: "3h ago",
    status: "Active",
    avatar: avatars[5],
    ownerId: "arma",
    pointBalance: 7200,
    joinedAt: "2026-05-23T09:00:00Z",
    referralCode: "INPE0526",
  },
  {
    id: "c7",
    name: "Andika Saputra",
    phone: "+62 818 4422 1133",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-reseller", "lb-refund"],
    listIds: ["ls-jakarta", "ls-surabaya", "ls-tips"],
    brandIds: ["brand-rimmel", "brand-clinique"],
    lastInteraction: "5h ago",
    status: "Active",
    avatar: avatars[6],
    ownerId: "arma",
    pointBalance: 990,
    joinedAt: "2024-06-04T09:00:00Z",
    referralCode: "ANSA0624",
  },
  {
    id: "c9",
    name: "Citra Halim",
    phone: "+62 856 1122 3344",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-repeat", "lb-skincare"],
    listIds: ["ls-launch", "ls-community"],
    brandIds: ["brand-laura"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[8],
    ownerId: "arma",
    pointBalance: 2100,
    joinedAt: "2025-02-09T09:00:00Z",
    referralCode: "CIHA0225",
  },
  {
    id: "c11",
    name: "Bayu Hartanto",
    phone: "+62 858 5544 3322",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-vip", "lb-reseller", "lb-team"],
    listIds: ["ls-vip", "ls-jakarta", "ls-highspend"],
    brandIds: ["brand-sisley", "brand-rimmel", "brand-nars"],
    lastInteraction: "3d ago",
    status: "Active",
    avatar: avatars[10],
    ownerId: "arma",
    pointBalance: 5430,
    joinedAt: "2024-05-14T09:00:00Z",
    referralCode: "BAHA0524",
  },
  {
    id: "c12",
    name: "Nadya Salsabila",
    phone: "+62 877 2211 4455",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-beauty-club", "lb-gift"],
    listIds: ["ls-bandung", "ls-launch", "ls-tips"],
    brandIds: ["brand-laura", "brand-ct"],
    lastInteraction: "4d ago",
    status: "Active",
    avatar: avatars[11],
    ownerId: "arma",
    pointBalance: 1880,
    joinedAt: "2024-06-19T09:00:00Z",
    referralCode: "NASA0624",
  },
  {
    id: "c13",
    name: "Ayu Fitriani",
    phone: "+62 812 8877 6655",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-vip"],
    listIds: ["ls-vip", "ls-jakarta"],
    brandIds: ["brand-dg"],
    lastInteraction: "1h ago",
    status: "Active",
    avatar: avatars[12],
    ownerId: "arma",
    pointBalance: 3200,
    joinedAt: "2024-04-24T09:00:00Z",
    referralCode: "AYFI0424",
  },
  {
    id: "c14",
    name: "Yusuf Priyanto",
    phone: "+62 821 3322 9988",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-reseller"],
    listIds: ["ls-launch", "ls-surabaya", "ls-lapsed"],
    brandIds: ["brand-rimmel"],
    lastInteraction: "3h ago",
    status: "Active",
    avatar: avatars[13],
    ownerId: "arma",
    pointBalance: 760,
    joinedAt: "2024-11-05T09:00:00Z",
    referralCode: "YUPR1124",
  },
  {
    id: "c15",
    name: "Tiara Hapsari",
    phone: "+62 857 4411 0022",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-beauty-club"],
    listIds: ["ls-community", "ls-launch", "ls-tips"],
    brandIds: ["brand-sisley"],
    lastInteraction: "5h ago",
    status: "Active",
    avatar: avatars[14],
    ownerId: "arma",
    pointBalance: 2340,
    joinedAt: "2025-03-10T09:00:00Z",
    referralCode: "TIHA0325",
  },
  {
    id: "c16",
    name: "Lina Wulandari",
    phone: "+62 813 6655 4433",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-vip", "lb-beauty-club"],
    listIds: ["ls-vip", "ls-community"],
    brandIds: ["brand-dg", "brand-laura", "brand-ct", "brand-nars"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[15],
    ownerId: "arma",
    pointBalance: 6100,
    joinedAt: "2024-08-15T09:00:00Z",
    referralCode: "LIWU0824",
  },
  {
    id: "c17",
    name: "Galih Santoso",
    phone: "+62 878 9900 1122",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-gift"],
    listIds: ["ls-jakarta", "ls-highspend"],
    brandIds: ["brand-bm", "brand-clinique"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[16],
    ownerId: "arma",
    pointBalance: 420,
    joinedAt: "2024-02-20T09:00:00Z",
    referralCode: "GASA0224",
  },
  {
    id: "c18",
    name: "Nita Kurniasari",
    phone: "+62 822 7788 5566",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-beauty-club"],
    listIds: ["ls-bandung", "ls-community", "ls-tips"],
    brandIds: ["brand-sisley"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[17],
    ownerId: "arma",
    pointBalance: 1560,
    joinedAt: "2024-09-25T09:00:00Z",
    referralCode: "NIKU0924",
  },
  {
    id: "c19",
    name: "Fajar Ramadhan",
    phone: "+62 819 5544 3311",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-reseller"],
    listIds: ["ls-launch", "ls-jakarta", "ls-surabaya"],
    brandIds: ["brand-rimmel"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[18],
    ownerId: "arma",
    pointBalance: 870,
    joinedAt: "2025-04-06T09:00:00Z",
    referralCode: "FARA0425",
  },
  {
    id: "c20",
    name: "Zahra Aulia",
    phone: "+62 856 0011 2233",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-vip"],
    listIds: ["ls-vip"],
    brandIds: ["brand-dg", "brand-ct"],
    lastInteraction: "3d ago",
    status: "Active",
    avatar: avatars[19],
    ownerId: "arma",
    pointBalance: 4100,
    joinedAt: "2025-11-11T09:00:00Z",
    referralCode: "ZAAU1125",
  },
  {
    id: "c21",
    name: "Mira Rahmawati",
    phone: "+62 815 4455 8899",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-fragrance", "lb-repeat"],
    listIds: ["ls-community", "ls-lapsed", "ls-tips"],
    brandIds: ["brand-laura", "brand-nars"],
    lastInteraction: "3d ago",
    status: "Active",
    avatar: avatars[20],
    ownerId: "arma",
    pointBalance: 290,
    joinedAt: "2026-06-16T09:00:00Z",
    referralCode: "MIRA0626",
  },
  {
    id: "c22",
    name: "Dian Puspita",
    phone: "+62 877 6677 3344",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-beauty-club"],
    listIds: ["ls-bandung"],
    brandIds: ["brand-sisley"],
    lastInteraction: "4d ago",
    status: "Active",
    avatar: avatars[21],
    ownerId: "arma",
    pointBalance: 1730,
    joinedAt: "2024-11-21T09:00:00Z",
    referralCode: "DIPU1124",
  },

  // ── BA Contacts ────────────────────────────────────────────────────
  {
    id: "c4",
    name: "Dewi Lestari",
    phone: "+62 811 5566 1122",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-highspend"],
    brandIds: ["brand-sisley"],
    lastInteraction: "1h ago",
    status: "Active",
    avatar: avatars[3],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-02-26T09:00:00Z",
  },
  {
    id: "c8",
    name: "Maya Kusuma",
    phone: "+62 819 6655 2244",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-surabaya", "ls-tips"],
    brandIds: ["brand-dg", "brand-ct"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[7],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-09-07T09:00:00Z",
  },
  {
    id: "c10",
    name: "Reza Wijaya",
    phone: "+62 857 8899 0011",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-rimmel", "brand-clinique"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[9],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2026-04-12T09:00:00Z",
  },
  {
    id: "c23",
    name: "Hesti Andriani",
    phone: "+62 811 2233 4455",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-laura", "brand-nars"],
    lastInteraction: "30m ago",
    status: "Active",
    avatar: avatars[22],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-05-17T09:00:00Z",
  },
  {
    id: "c24",
    name: "Indra Wahyudi",
    phone: "+62 821 8877 6655",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: ["ls-tips"],
    brandIds: ["brand-bm"],
    lastInteraction: "1h ago",
    status: "Active",
    avatar: avatars[23],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-12-22T09:00:00Z",
  },
  {
    id: "c25",
    name: "Wulan Sari",
    phone: "+62 857 3344 5566",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-lapsed"],
    brandIds: ["brand-dg", "brand-ct"],
    lastInteraction: "2h ago",
    status: "Active",
    avatar: avatars[24],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-07-03T09:00:00Z",
  },
  {
    id: "c26",
    name: "Kevin Nugroho",
    phone: "+62 812 9900 8877",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: ["ls-surabaya", "ls-highspend"],
    brandIds: ["brand-sisley"],
    lastInteraction: "4h ago",
    status: "Active",
    avatar: avatars[25],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2026-02-08T09:00:00Z",
  },
  {
    id: "c27",
    name: "Sinta Bella",
    phone: "+62 819 1122 7788",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-tips"],
    brandIds: ["brand-rimmel"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[26],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-03-13T09:00:00Z",
  },
  {
    id: "c28",
    name: "Rizal Pratama",
    phone: "+62 878 5566 4433",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-laura", "brand-nars"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[27],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-10-18T09:00:00Z",
  },
  {
    id: "c29",
    name: "Olivia Lim",
    phone: "+62 813 3344 9900",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-bm", "brand-ct"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[28],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-05-23T09:00:00Z",
  },
  {
    id: "c30",
    name: "Eka Marlinda",
    phone: "+62 856 7788 1122",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-tips"],
    brandIds: ["brand-dg", "brand-sisley", "brand-clinique"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[29],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: joinedDaysAgo(6),
  },
  {
    id: "c31",
    name: "Mia Hartanti",
    phone: "+62 812 1100 2233",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-surabaya"],
    brandIds: ["brand-sisley"],
    lastInteraction: "45m ago",
    status: "Active",
    avatar: avatars[30],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-01-09T09:00:00Z",
  },
  {
    id: "c32",
    name: "Fauzan Akbar",
    phone: "+62 821 4455 6677",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: ["ls-lapsed", "ls-highspend"],
    brandIds: ["brand-rimmel"],
    lastInteraction: "2h ago",
    status: "Active",
    avatar: avatars[31],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-08-14T09:00:00Z",
  },
  {
    id: "c33",
    name: "Nadia Pramesti",
    phone: "+62 857 9988 1100",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: ["ls-tips"],
    brandIds: ["brand-laura", "brand-ct", "brand-nars"],
    lastInteraction: "3h ago",
    status: "Active",
    avatar: avatars[32],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-03-19T09:00:00Z",
  },
  {
    id: "c34",
    name: "Bintang Ramadan",
    phone: "+62 813 5544 7788",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-bm"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[33],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-10-24T09:00:00Z",
  },
  {
    id: "c35",
    name: "Clara Santika",
    phone: "+62 878 2211 3344",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-dg"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[34],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: joinedDaysAgo(3),
  },
  {
    id: "c36",
    name: "Ariel Wijaya",
    phone: "+62 812 6677 8899",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: ["ls-surabaya", "ls-tips"],
    brandIds: ["brand-sisley"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[35],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2024-06-10T09:00:00Z",
  },
  {
    id: "c37",
    name: "Fina Rahayu",
    phone: "+62 819 3322 5566",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-ba"],
    listIds: [],
    brandIds: ["brand-rimmel", "brand-laura", "brand-ct"],
    lastInteraction: "2d ago",
    status: "Active",
    avatar: avatars[36],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-01-15T09:00:00Z",
  },
  {
    id: "c38",
    name: "Dodi Kurnia",
    phone: "+62 856 4433 9900",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-ba"],
    listIds: ["ls-highspend"],
    brandIds: ["brand-bm", "brand-nars", "brand-clinique"],
    lastInteraction: "3d ago",
    status: "Active",
    avatar: avatars[37],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: "2025-08-20T09:00:00Z",
  },
  /* The newest members. Member age counts from the first chat with ARMA, so
   * these three are what the first week looks like: two still inside the
   * seven-day New Member window — one of them on its last day — and one who
   * has just come out of it. None of them has ordered yet. */
  {
    id: "c39",
    name: "Salma Oktaviani",
    phone: "+62 812 7788 1221",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-first-order"],
    listIds: ["ls-tips"],
    brandIds: ["brand-bm"],
    lastInteraction: "2h ago",
    status: "Active",
    avatar: avatars[38],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: joinedDaysAgo(2),
  },
  {
    id: "c40",
    name: "Reni Puspasari",
    phone: "+62 813 6611 4455",
    channel: "whatsapp",
    gender: "Female",
    labelIds: ["lb-first-order"],
    listIds: ["ls-community", "ls-tips"],
    brandIds: ["brand-rimmel"],
    lastInteraction: "Yesterday",
    status: "Active",
    avatar: avatars[39],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: joinedDaysAgo(7),
  },
  {
    id: "c41",
    name: "Gilang Prasetyo",
    phone: "+62 877 2200 9933",
    channel: "whatsapp",
    gender: "Male",
    labelIds: ["lb-skincare"],
    listIds: ["ls-launch"],
    brandIds: ["brand-clinique"],
    lastInteraction: "4d ago",
    status: "Active",
    avatar: avatars[40],
    ownerId: "arma",
    pointBalance: 0,
    joinedAt: joinedDaysAgo(9),
  },
];

export type Message = {
  id: string;
  from: "them" | "me";
  text: string;
  time: string;
  status?: "sent" | "delivered" | "read";
  // Who authored this outgoing ("me") message — Arma's autopilot or a
  // teammate after taking over. Irrelevant for incoming ("them") messages.
  sentBy?: "arma" | "human";
  /** The teammate who wrote it, for a human-sent message. The dashboard
   *  shows this name; the customer's WhatsApp still shows Arma. */
  sentByName?: string;
};

export const threadsByContact: Record<string, Message[]> = {
  c1: [
    {
      id: "m1",
      from: "them",
      text: "Halo kak! Lipstick Velvet Rouge shade 03 ready stock ga?",
      time: "10:22",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Halo Putri! Shade 03 baru restock pagi ini. Mau aku reserve satu?",
      time: "10:23",
      status: "read",
    },
    {
      id: "m3",
      from: "them",
      text: "Mau dong 🙏 boleh pakai diskon Beauty Club ku?",
      time: "10:24",
    },
    {
      id: "m4",
      from: "me",
      sentBy: "arma",
      text: "Sudah diaplikasikan. Diskon *Beauty Club 15%* sudah masuk ya. Link checkout privat: https://aroma-abadi.id/checkout/velvet-rouge-03?ref=putri-22&promo=beautyclub15",
      time: "10:25",
      status: "read",
    },
    { id: "m5", from: "them", text: "Makasih banyak! Aku checkout sekarang ya.", time: "10:26" },
  ],
  c2: [
    {
      id: "m1",
      from: "them",
      text: "Min, untuk reseller Glow Serum minimum order berapa pcs?",
      time: "09:48",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Halo Bagus! Mulai 24 pcs untuk harga reseller. Aku kirim katalognya ya.",
      time: "09:50",
      status: "delivered",
    },
  ],
  c3: [
    {
      id: "m1",
      from: "them",
      text: "Mau pesan hampers Lebaran 120 pax untuk karyawan kami.",
      time: "Yesterday",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Siap! Aku kirim katalog corporate + harga bulk sekarang.",
      time: "Yesterday",
      status: "read",
    },
    { id: "m3", from: "them", text: "Oke, aku loop in tim procurement kami.", time: "Yesterday" },
  ],
  // BA Inbox threads
  c4: [
    {
      id: "m1",
      from: "them",
      text: "Halo Arma! Gimana cara handle customer yang tanya perbedaan Sisley vs Rimmel?",
      time: "13:10",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Halo Dewi! Sisley lebih premium & fokus ke skincare-makeup hybrid, cocok untuk kulit mature. Rimmel lebih playful & terjangkau, target younger crowd. Kalau customernya 25–35 tahun, sarankan Sisley untuk daily luxury. Mau script lengkapnya?",
      time: "13:12",
      status: "read",
    },
    { id: "m3", from: "them", text: "Mau dong Arma, makasih banyak!", time: "13:13" },
  ],
  c8: [
    {
      id: "m1",
      from: "them",
      text: "Arma tolong jelasin kandungan Glow Serum buat aku presentasiin ke customer.",
      time: "Yesterday",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Glow Serum mengandung: Niacinamide 5% (pori-pori & cerah), Hyaluronic Acid (hidrasi), Vitamin C stabilized (antioksidan), dan Peptide Complex (anti-aging). Key selling point: cocok untuk semua skin type, non-comedogenic, hasil terlihat dalam 2 minggu.",
      time: "Yesterday",
      status: "read",
    },
  ],
  c23: [
    {
      id: "m1",
      from: "them",
      text: "Arma, shade berapa yang paling laris bulan ini?",
      time: "14:30",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Bulan ini top seller: Velvet Rouge Shade 03 (Rosewood), Shade 07 (Burgundy), dan Shade 11 (Nude Mauve). Shade 03 paling cepat habis, stok di gudang tinggal 48 pcs.",
      time: "14:31",
      status: "read",
    },
    {
      id: "m3",
      from: "them",
      text: "Oke noted! Aku rekomendasi yang itu dulu ke customer.",
      time: "14:32",
    },
  ],
  c24: [
    {
      id: "m1",
      from: "them",
      text: "Cara jelasin benefit Laura Mercier ke customer baru gimana Arma?",
      time: "13:45",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Untuk customer baru Laura Mercier: fokus pada 3 hal: (1) iconic Translucent Setting Powder yang viral, (2) Kaviar Stick untuk on-the-go touch up, (3) Flawless Lumiere Foundation yang buildable. Opening yang works: 'Kalau mau tampilan natural tapi tahan lama, Laura Mercier adalah jawabannya.'",
      time: "13:47",
      status: "delivered",
    },
  ],
  c27: [
    {
      id: "m1",
      from: "them",
      text: "Diskon event 12.12 berlaku untuk produk apa aja Arma?",
      time: "Yesterday",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "12.12 berlaku untuk semua SKU kecuali limited edition & new arrival (< 30 hari). Diskon: 20% untuk single item, 30% untuk bundle 3 produk. Kode promo: ARMA1212. Valid 12 Des 00:00–23:59.",
      time: "Yesterday",
      status: "read",
    },
    {
      id: "m3",
      from: "them",
      text: "Siap Arma! Aku info ke semua customer aku.",
      time: "Yesterday",
    },
  ],
  c31: [
    {
      id: "m1",
      from: "them",
      text: "Arma, ada tips untuk upsell ke customer yang udah beli foundation?",
      time: "45m",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Teknik upsell paling efektif: tawarkan setting powder + brush set sebagai 'completing the look'. Bundle harga juga works. Kalau customer udah beli foundation Sisley, tawarkan Sisley Skincare untuk prep sebelum makeup.",
      time: "43m",
      status: "delivered",
    },
  ],
  c32: [
    {
      id: "m1",
      from: "them",
      text: "Gimana cara jelasin perbedaan Rimmel Stay Matte vs Lasting Finish ke customer?",
      time: "2h",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Stay Matte: matte finish, cocok kulit berminyak, coverage medium. Lasting Finish: lebih buildable, semi-matte, tahan 25 jam. Customer dengan kombinasi skin → Lasting Finish. Kulit oily → Stay Matte.",
      time: "1h 58m",
      status: "read",
    },
    { id: "m3", from: "them", text: "Oke thanks Arma! Berguna banget.", time: "1h 55m" },
  ],
  c33: [
    {
      id: "m1",
      from: "them",
      text: "Arma, stok Laura Mercier Translucent Powder kapan restocknya?",
      time: "3h",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Restock dijadwalkan minggu depan. Aku sudah masukkan nama kamu di waitlist notif. Untuk customer yang minta, bisa tawarkan Laura Mercier Loose Setting Powder sebagai alternatif sementara.",
      time: "2h 58m",
      status: "read",
    },
  ],
  c34: [
    {
      id: "m1",
      from: "them",
      text: "Script untuk handle customer yang complain warna bareMinerals tidak sesuai foto?",
      time: "Yesterday",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Gunakan script ini: 'Terima kasih feedbacknya! Warna mineral makeup memang bisa terlihat berbeda tergantung pencahayaan & undertone kulit. Boleh saya bantu carikan shade yang lebih pas dengan skin tone kamu?' Tawarkan swatch test jika di store.",
      time: "Yesterday",
      status: "read",
    },
    { id: "m3", from: "them", text: "Perfect, aku save dulu ya Arma.", time: "Yesterday" },
  ],
  c35: [
    {
      id: "m1",
      from: "them",
      text: "Cara presentasi Dior Beauty ke customer baru yang belum familiar gimana Arma?",
      time: "Yesterday",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Opening yang works: 'Dior Beauty bukan sekedar makeup, ini adalah art. Setiap produk dirancang oleh creative director Dior untuk menonjolkan keindahan natural kamu.' Fokus pada 3 hero product: Rouge Dior Lipstick, Backstage Foundation, Airflash Setting Spray.",
      time: "Yesterday",
      status: "delivered",
    },
  ],
  c36: [
    {
      id: "m1",
      from: "them",
      text: "Arma ada SOP untuk handling retur produk Sisley di store?",
      time: "2d",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "SOP retur Sisley: (1) Cek struk & kondisi produk, (2) Jika < 7 hari & sealed → full refund, (3) Jika sudah dibuka → exchange atau store credit, (4) Foto kondisi produk sebelum proses. Lapor ke supervisor jika nilai > 500rb.",
      time: "2d",
      status: "read",
    },
  ],
  c37: [
    {
      id: "m1",
      from: "them",
      text: "Berapa target penjualan per bulan untuk BA level junior Arma?",
      time: "2d",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Target BA Junior: Rp 15–20 juta/bulan. Target BA Regular: Rp 25–35 juta/bulan. Senior BA: Rp 40–60 juta/bulan. Supervisor: Rp 75 juta+/bulan. Bonus berlaku jika melebihi target 10%.",
      time: "2d",
      status: "read",
    },
    { id: "m3", from: "them", text: "Noted Arma, makasih infonya!", time: "2d" },
  ],
  c38: [
    {
      id: "m1",
      from: "them",
      text: "Cara demo aplikasi bareMinerals yang bener ke customer gimana?",
      time: "3d",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Demo bareMinerals: (1) Mulai dengan Prep Step Primer, (2) Swirl-tap-buff foundation dengan kabuki brush gerakan melingkar, (3) Highlight dengan Luminizer, (4) Set dengan Mineral Veil. Key message: bebas paraben, cocok untuk sensitive skin.",
      time: "3d",
      status: "read",
    },
  ],
  c10: [
    {
      id: "m1",
      from: "them",
      text: "Script untuk closing customer yang masih ragu-ragu ada ga Arma?",
      time: "2d",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Coba script ini: 'Saya paham kamu masih pertimbangkan. Rimmel Stay Matte ini best seller kami karena hasil matte-nya tahan seharian bahkan di cuaca panas. Kalau mau, aku bisa bantu pilih shade yang paling cocok untuk skin tone kamu.' Fokus pada social proof + personalisasi.",
      time: "2d",
      status: "read",
    },
    { id: "m3", from: "them", text: "Oke mantap, aku coba script itu!", time: "2d" },
  ],
  c25: [
    {
      id: "m1",
      from: "them",
      text: "Arma ada template follow-up untuk customer yang belum checkout?",
      time: "2h",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Pakai template ini: 'Halo [nama]! Kamu sempat lihat [produk DG/Dolce & Gabbana] kemarin. Stoknya terbatas nih, mau aku reserve dulu? Berlaku 24 jam 😊.' Kirim H+1 setelah mereka browse, open rate-nya tinggi banget.",
      time: "2h",
      status: "delivered",
    },
  ],
  c28: [
    {
      id: "m1",
      from: "them",
      text: "Arma, bedanya Laura Mercier Loose vs Pressed Setting Powder apa ya?",
      time: "Yesterday",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Loose Powder: lebih ringan, airbrush finish, ideal untuk bake technique & full coverage look. Pressed Powder: lebih travel-friendly, touch-up on-the-go, finish lebih natural. Customer yang aktif di luar → sarankan Pressed. Home/studio use → Loose.",
      time: "Yesterday",
      status: "read",
    },
    { id: "m3", from: "them", text: "Ngerti Arma, makasih penjelasannya!", time: "Yesterday" },
  ],
  c29: [
    {
      id: "m1",
      from: "them",
      text: "Arma, minimum stok di store berapa buat bareMinerals?",
      time: "2d",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Minimum stok bareMinerals per store: Original Foundation 6 SKU (masing-masing 3 pcs), Blush Color Infusion 4 variant (2 pcs each), Prep Step Primer 5 pcs, Mineral Veil 4 pcs. Total sekitar 30–35 pcs. Kalau stok < 50% trigger reorder ya.",
      time: "2d",
      status: "read",
    },
  ],
  c30: [
    {
      id: "m1",
      from: "them",
      text: "Arma, ada promo bundling Dior x Sisley ga bulan ini?",
      time: "2d",
    },
    {
      id: "m2",
      from: "me",
      sentBy: "arma",
      text: "Bulan ini belum ada bundling lintas brand. Yang ada: Sisley bundle: beli foundation + setting powder hemat 15%. Dior bundle: Rouge Dior + Backstage Foundation paket launch harga spesial. Kalau customer minta kombinasi keduanya, bisa custom quote ya.",
      time: "2d",
      status: "read",
    },
    { id: "m3", from: "them", text: "Oke Arma siap, makasih!", time: "2d" },
  ],
};

export type Conversation = {
  id: string;
  contactId: string;
  channel: Channel;
  preview: string;
  time: string;
  unread: number;
  pinned?: boolean;
};

export const conversations: Conversation[] = [
  // Customer Inbox — transaksi & pembelian produk
  {
    id: "t1",
    contactId: "c1",
    channel: "whatsapp",
    preview: "Makasih banyak! Aku checkout sekarang ya.",
    time: "10:26",
    unread: 2,
    pinned: true,
  },
  {
    id: "t2",
    contactId: "c2",
    channel: "whatsapp",
    preview: "Min, untuk reseller Glow Serum minimum order…",
    time: "09:48",
    unread: 1,
  },
  {
    id: "t3",
    contactId: "c3",
    channel: "whatsapp",
    preview: "Oke, aku loop in tim procurement kami.",
    time: "Yesterday",
    unread: 0,
  },
  {
    id: "t5",
    contactId: "c5",
    channel: "whatsapp",
    preview: "Paket order #AA-82201 sudah sampai, makasih!",
    time: "2d",
    unread: 0,
  },
  {
    id: "t6",
    contactId: "c6",
    channel: "whatsapp",
    preview: "Ada diskon bundle Glow Set ga?",
    time: "2d",
    unread: 3,
  },
  {
    id: "t7",
    contactId: "c7",
    channel: "whatsapp",
    preview: "Besok aku kirim PO yang sudah ditandatangani.",
    time: "3d",
    unread: 0,
  },
  {
    id: "t13",
    contactId: "c13",
    channel: "whatsapp",
    preview: "Bisa COD kak untuk area Jakarta Selatan?",
    time: "1h",
    unread: 1,
  },
  {
    id: "t15",
    contactId: "c15",
    channel: "whatsapp",
    preview: "Mau order Glow Serum 3 botol, ada promo ga?",
    time: "5h",
    unread: 0,
  },
  {
    id: "t16",
    contactId: "c16",
    channel: "whatsapp",
    preview: "Sudah transfer ya kak, buktinya aku kirim.",
    time: "Yesterday",
    unread: 2,
  },
  {
    id: "t20",
    contactId: "c20",
    channel: "whatsapp",
    preview: "Velvet Rouge shade 07 ada stoknya kak?",
    time: "3d",
    unread: 0,
  },

  // BA Inbox — Beauty Advisor bertanya tentang produk ke Arma
  {
    id: "t4",
    contactId: "c4",
    channel: "whatsapp",
    preview: "Arma, gimana cara handle customer yang tanya perbedaan Sisley vs Rimmel?",
    time: "1h",
    unread: 2,
  },
  {
    id: "t8",
    contactId: "c8",
    channel: "whatsapp",
    preview: "Arma tolong jelasin kandungan Glow Serum buat aku presentasiin ke customer.",
    time: "Yesterday",
    unread: 1,
  },
  {
    id: "t10",
    contactId: "c10",
    channel: "whatsapp",
    preview: "Script untuk closing customer yang masih ragu-ragu ada ga Arma?",
    time: "2d",
    unread: 0,
  },
  {
    id: "t23",
    contactId: "c23",
    channel: "whatsapp",
    preview: "Arma, shade berapa yang paling laris bulan ini?",
    time: "30m",
    unread: 3,
  },
  {
    id: "t24",
    contactId: "c24",
    channel: "whatsapp",
    preview: "Cara jelasin benefit Laura Mercier ke customer baru gimana?",
    time: "1h",
    unread: 1,
  },
  {
    id: "t25",
    contactId: "c25",
    channel: "whatsapp",
    preview: "Arma ada template follow-up untuk customer yang belum checkout?",
    time: "2h",
    unread: 0,
  },
  {
    id: "t27",
    contactId: "c27",
    channel: "whatsapp",
    preview: "Diskon event 12.12 berlaku untuk produk apa aja Arma?",
    time: "Yesterday",
    unread: 2,
  },
  {
    id: "t29",
    contactId: "c29",
    channel: "whatsapp",
    preview: "Arma, minimum stok di store berapa buat bareMinerals?",
    time: "2d",
    unread: 0,
  },
  {
    id: "t31",
    contactId: "c31",
    channel: "whatsapp",
    preview: "Arma, ada tips untuk upsell ke customer yang udah beli foundation?",
    time: "45m",
    unread: 1,
  },
  {
    id: "t32",
    contactId: "c32",
    channel: "whatsapp",
    preview: "Oke thanks Arma! Berguna banget.",
    time: "2h",
    unread: 0,
  },
  {
    id: "t33",
    contactId: "c33",
    channel: "whatsapp",
    preview: "Arma, stok Laura Mercier Translucent Powder kapan restocknya?",
    time: "3h",
    unread: 1,
  },
  {
    id: "t34",
    contactId: "c34",
    channel: "whatsapp",
    preview: "Perfect, aku save dulu ya Arma.",
    time: "Yesterday",
    unread: 0,
  },
  {
    id: "t35",
    contactId: "c35",
    channel: "whatsapp",
    preview: "Cara presentasi Dior Beauty ke customer baru yang belum familiar gimana?",
    time: "Yesterday",
    unread: 2,
  },
  {
    id: "t36",
    contactId: "c36",
    channel: "whatsapp",
    preview: "Arma ada SOP untuk handling retur produk Sisley di store?",
    time: "2d",
    unread: 0,
  },
  {
    id: "t37",
    contactId: "c37",
    channel: "whatsapp",
    preview: "Noted Arma, makasih infonya!",
    time: "2d",
    unread: 0,
  },
  {
    id: "t38",
    contactId: "c38",
    channel: "whatsapp",
    preview: "Cara demo aplikasi bareMinerals yang bener ke customer gimana?",
    time: "3d",
    unread: 0,
  },
  {
    id: "t28",
    contactId: "c28",
    channel: "whatsapp",
    preview: "Arma, bedanya Laura Mercier Loose vs Pressed Setting Powder apa ya?",
    time: "Yesterday",
    unread: 1,
  },
  {
    id: "t30",
    contactId: "c30",
    channel: "whatsapp",
    preview: "Arma, ada promo bundling Dior x Sisley ga bulan ini?",
    time: "2d",
    unread: 0,
  },
];

export type Template = {
  id: string;
  name: string;
  /** The name of a TemplateCategory. A plain string rather than a union, because
   * categories are editable from the UI now and a closed union could not hold
   * one the user typed. */
  category: string;
  channel: Channel;
  status: "Approved" | "Pending" | "Rejected" | "Draft";
  updated: string;
  body: string;
  groupId?: string;
  language?: string;
  /** WhatsApp template chrome around the body. */
  headerType?: "none" | "text" | "image" | "video" | "document";
  headerText?: string;
  /** Data URL of the uploaded header image, video or document, when headerType
   * is one of those. Data URLs keep the prototype self-contained — no upload
   * endpoint. */
  headerMediaUrl?: string;
  headerMediaName?: string;
  footer?: string;
  rejectionReason?: string;
  promoCodeId?: string;
};

export type TemplateTone =
  "primary" | "indigo" | "pink" | "emerald" | "amber" | "sky" | "violet" | "slate" | "rose";

export type TemplateGroup = {
  id: string;
  name: string;
  color: TemplateTone;
};

/** Categories are managed the same way groups are, so one can be added, renamed
 * or removed without a code change. Seeded with the four that used to be hard
 * coded, keeping their original colours. */
export type TemplateCategory = {
  id: string;
  name: string;
  color: TemplateTone;
};

export const initialTemplateCategories: TemplateCategory[] = [
  { id: "tc-marketing", name: "Marketing", color: "primary" },
  { id: "tc-utility", name: "Utility", color: "sky" },
  { id: "tc-service", name: "Service", color: "violet" },
  { id: "tc-reminder", name: "Reminder", color: "amber" },
];

export const initialTemplateGroups: TemplateGroup[] = [
  { id: "tg-promotions", name: "Promotions", color: "pink" },
  { id: "tg-loyalty", name: "Beauty Club", color: "amber" },
  { id: "tg-cs", name: "Customer Service", color: "sky" },
  { id: "tg-events", name: "Events", color: "violet" },
  { id: "tg-launches", name: "SKU Launches", color: "indigo" },
  { id: "tg-leadnurture", name: "Lead Nurturing", color: "emerald" },
  { id: "tg-transactional", name: "Transactional", color: "slate" },
];

export const TEMPLATE_LANGUAGES = [
  { code: "id_ID", name: "Indonesian" },
  { code: "en_US", name: "English (US)" },
  { code: "en_GB", name: "English (UK)" },
] as const;

export const templates: Template[] = [
  {
    id: "tp1",
    name: "Velvet Rouge Launch",
    category: "Marketing",
    channel: "whatsapp",
    status: "Approved",
    updated: "2h ago",
    headerType: "text",
    headerText: "Velvet Rouge sudah hadir",
    body: "Hi {{name}}, koleksi Velvet Rouge baru saja launching! VIP Beauty Club dapat akses 24 jam lebih awal. Tap untuk belanja.",
    groupId: "tg-promotions",
    language: "id_ID",
  },
  {
    id: "tp2",
    name: "Order Shipped",
    category: "Utility",
    channel: "whatsapp",
    status: "Approved",
    updated: "1d ago",
    headerType: "text",
    headerText: "Pesanan kamu dalam perjalanan",
    body: "Order kamu {{order}} sudah dikirim. Lacak di sini: {{tracking}}",
    groupId: "tg-transactional",
    language: "id_ID",
  },
  {
    id: "tp3",
    name: "Cart Reminder",
    category: "Marketing",
    channel: "whatsapp",
    status: "Approved",
    updated: "3d ago",
    body: "Hi {{name}}, cart kamu masih nunggu. Kami hold {{product}} untuk 24 jam ke depan.",
    groupId: "tg-promotions",
    language: "id_ID",
  },
  {
    id: "tp4",
    name: "Reminder Beauty Class",
    category: "Reminder",
    channel: "whatsapp",
    status: "Approved",
    updated: "1w ago",
    body: "Reminder: kelas makeup kamu besok jam {{class-time}} bersama {{instructor}}.",
    groupId: "tg-events",
    language: "id_ID",
  },
  {
    id: "tp5",
    name: "Ticket Follow-up",
    category: "Service",
    channel: "whatsapp",
    status: "Pending",
    updated: "5h ago",
    body: "Hi {{name}}, kami follow-up tiket #{{ticket}}. Sudah teratasi?",
    groupId: "tg-cs",
    language: "id_ID",
  },
  {
    id: "tp6",
    name: "Beauty Club Upgrade",
    category: "Marketing",
    channel: "whatsapp",
    status: "Draft",
    updated: "30m ago",
    headerType: "text",
    headerText: "Selamat datang di tier Platinum",
    body: "Selamat {{name}}! Kamu naik ke tier Platinum. Berikut benefit baru untukmu.",
    groupId: "tg-loyalty",
    language: "id_ID",
  },
  {
    id: "tp7",
    name: "Restock Alert",
    category: "Utility",
    channel: "whatsapp",
    status: "Approved",
    updated: "2w ago",
    body: "{{product}} yang kamu wishlist sudah ready stock lagi. Tap untuk order.",
    groupId: "tg-transactional",
    language: "id_ID",
  },
  {
    id: "tp8",
    name: "Payment Failed",
    category: "Service",
    channel: "whatsapp",
    status: "Pending",
    updated: "6h ago",
    body: "Halo {{name}}, pembayaran order {{order}} gagal. Coba lagi di sini.",
    groupId: "tg-cs",
    language: "id_ID",
  },
  {
    id: "tp9",
    name: "Flash Sale",
    category: "Marketing",
    channel: "whatsapp",
    status: "Rejected",
    updated: "1d ago",
    body: "🔥 FLASH SALE {{name}}! DISKON 80% SEMUA PRODUK, KLIK SEKARANG!",
    groupId: "tg-promotions",
    language: "id_ID",
    rejectionReason:
      "Content uses all-caps and excessive promotional language, which violates WhatsApp Business policy.",
  },
  {
    id: "tp-sisley-1to1",
    name: "Sisley Personal Code",
    category: "Marketing",
    channel: "whatsapp",
    status: "Approved",
    updated: "3d ago",
    body: "Hi {{name}}, ini kode khusus kamu: {{promo-SISLEY150K}} untuk potongan Rp150.000 untuk produk Sisley. Kode ini hanya bisa dipakai olehmu ya!",
    groupId: "tg-promotions",
    language: "id_ID",
    // 1-to-1: Broadcast mints one code per recipient from this promo.
    promoCodeId: "promo-2",
  },
];

/** One execution of a broadcast. A one-off send has exactly one; a recurring
 * broadcast gets one per occurrence. This is what the Broadcast Logs table
 * lists, and what each session's analytics is measured over. */
export type BroadcastRun = {
  id: string;
  /** Display timestamp, e.g. "29 Jul 2026 · 09:00". */
  sentAt: string;
  /** Real ISO date (YYYY-MM-DD). */
  sentAtDate: string;
  audience: number;
  reach: number;
  delivered: number;
  read: number;
  failed: number;
  status: "Success" | "Partial" | "Failed";
};

/** How often a recurring broadcast goes out. Written in plain language because
 * that is how the sender set it up and how they read it back. */
export type BroadcastRecurrence = {
  /** e.g. "Every Wednesday". */
  summary: string;
  /** Send time in the workspace timezone, e.g. "09:00". */
  time: string;
  startDate: string;
  endDate?: string;
  /** Next occurrence; absent once the series has ended. */
  nextRunAt?: string;
};

export type Broadcast = {
  id: string;
  name: string;
  channel: Channel;
  audience: string;
  reach: number;
  delivered: number;
  read: number;
  clicks: number;
  sentAt: string;
  /** Real ISO date (YYYY-MM-DD) — only set for "Sent" broadcasts, used to filter Overview metrics by date range. */
  sentAtDate?: string;
  /** Real ISO date the broadcast was created — the earliest date any of its
   * activity can fall on, so date filters clamp their start to it. */
  createdAtDate?: string;
  status: "Sent" | "Scheduled" | "Draft";
  channelId?: string;
  listIds?: string[];
  totalAudience?: number;
  sendMode?: "now" | "schedule" | "recurring";
  /** Whether a scheduled or recurring broadcast is currently armed. A one-off
   * send has no activation state — it has either gone out or it hasn't.
   * A scheduled broadcast left inactive past its send time can't be armed
   * again: that send is blocked, not merely paused. */
  activation?: "active" | "inactive";
  /** Set when sendMode is "recurring" — the cadence the series runs on. */
  recurrence?: BroadcastRecurrence;
  /** Send history for a recurring broadcast, newest last. A one-off send
   * leaves this empty and its single run is derived from the totals above. */
  runs?: BroadcastRun[];
  scheduleDate?: string;
  scheduleTime?: string;
  createdBy?: string;
  createdAt?: string;
  contentMode?: "template" | "manual";
  /** Conditions the sender narrowed the audience with, kept so reopening a
   * draft restores the filter they built. */
  conditions?: { id: string; propertyKey: string; operator: string; value: string }[];
  templateId?: string;
  /** Set when the template carries a 1-to-1 promo: which promo was handed out,
   * and the individual code each recipient received. */
  promoCodeId?: string;
  recipientCodes?: { contactId: string; contactName: string; code: string }[];
  /** The message's header, as it went out. WhatsApp puts it above the body:
   * a line of text, or an image or video. Captured from the template at send
   * time, so editing the template later doesn't rewrite what was sent. */
  headerType?: "none" | "text" | "image" | "video" | "document";
  headerText?: string;
  headerMediaUrl?: string;
  headerMediaName?: string;
  body?: string;
  footer?: string;
  buttons?: { label: string; kind: "quick_reply" | "url" | "phone" }[];
  replied?: number;
  failed?: number;
};

const authoredBroadcasts: Broadcast[] = [
  {
    id: "b1",
    name: "Velvet Rouge: VIP Early Access",
    channel: "whatsapp",
    audience: "VIP · 12,408",
    reach: 12408,
    delivered: 12380,
    read: 11244,
    clicks: 4128,
    sentAt: "Today · 09:00",
    sentAtDate: "2026-07-30",
    status: "Sent",
    channelId: "wa-main",
    listIds: ["ls-vip", "ls-launch"],
    totalAudience: 12408,
    sendMode: "now",
    createdAtDate: "2026-07-30",
    createdBy: "Putri Anggraini",
    createdAt: "Today · 08:42",
    contentMode: "template",
    templateId: "tp1",
    body: "Hi {{name}}, koleksi Velvet Rouge baru saja launching! VIP dapat akses 24 jam lebih awal.",
    footer: "Balas STOP untuk berhenti.",
    buttons: [{ label: "Belanja sekarang", kind: "url" }],
    replied: 824,
    failed: 28,
  },
  {
    id: "b-sisley-1to1",
    name: "Sisley Summer Sale: Personal Codes",
    channel: "whatsapp",
    audience: "VIP Customers · 4",
    reach: 4,
    delivered: 4,
    read: 4,
    clicks: 3,
    sentAt: "19 Jul 2026 · 09:00",
    sentAtDate: "2026-07-19",
    status: "Sent",
    channelId: "wa-main",
    listIds: ["ls-vip"],
    totalAudience: 4,
    sendMode: "now",
    createdAtDate: "2026-07-19",
    createdBy: "Noor Hassan",
    createdAt: "19 Jul 2026 · 08:30",
    contentMode: "template",
    templateId: "tp-sisley-1to1",
    promoCodeId: "promo-2",
    recipientCodes: [
      { contactId: "c3", contactName: "Siti Rahmawati", code: "SISLEY150KSIRA" },
      { contactId: "c6", contactName: "Indah Permata", code: "SISLEY150KINPE" },
      { contactId: "c15", contactName: "Tiara Hapsari", code: "SISLEY150KTIHA" },
      { contactId: "c22", contactName: "Dian Puspita", code: "SISLEY150KDIPU" },
    ],
    body: "Hi {{name}}, ini kode khusus kamu: {{promo-SISLEY150K}} untuk potongan Rp150.000 untuk produk Sisley. Kode ini hanya bisa dipakai olehmu ya!",
    replied: 1,
    failed: 0,
  },
  {
    id: "b2",
    name: "Glow Serum: Reseller Promo",
    channel: "whatsapp",
    audience: "Reseller · 4,910",
    reach: 4910,
    delivered: 4880,
    read: 4112,
    clicks: 1342,
    sentAt: "Yesterday",
    sentAtDate: "2026-07-29",
    status: "Sent",
    channelId: "wa-bdg",
    listIds: ["ls-launch"],
    totalAudience: 4910,
    sendMode: "recurring",
    recurrence: {
      summary: "Every Wednesday",
      time: "09:00",
      startDate: "08 Jul 2026",
      nextRunAt: "05 Aug 2026 · 09:00",
    },
    // Four weekly sends so far; the per-run figures add up to the totals above.
    runs: [
      {
        id: "b2-run-1",
        sentAt: "19 Jul 2026 · 09:00",
        sentAtDate: "2026-07-19",
        audience: 1180,
        reach: 1180,
        delivered: 1172,
        read: 968,
        failed: 8,
        status: "Success",
      },
      {
        id: "b2-run-2",
        sentAt: "26 Jul 2026 · 09:00",
        sentAtDate: "2026-07-26",
        audience: 1216,
        reach: 1216,
        delivered: 1208,
        read: 1014,
        failed: 8,
        status: "Success",
      },
      {
        id: "b2-run-3",
        sentAt: "22 Jul 2026 · 09:00",
        sentAtDate: "2026-07-22",
        audience: 1242,
        reach: 1242,
        delivered: 1236,
        read: 1048,
        failed: 6,
        status: "Success",
      },
      {
        id: "b2-run-4",
        sentAt: "29 Jul 2026 · 09:00",
        sentAtDate: "2026-07-29",
        audience: 1272,
        reach: 1272,
        delivered: 1264,
        read: 1082,
        failed: 8,
        status: "Success",
      },
    ],
    createdAtDate: "2026-07-07",
    createdBy: "Bagus Pratama",
    createdAt: "Yesterday · 17:10",
    contentMode: "template",
    templateId: "tp3",
    body: "Hi {{name}}, harga reseller Glow Serum bulan ini turun. Order minimum 24 pcs.",
    footer: "Aroma Abadi",
    buttons: [{ label: "Lihat katalog", kind: "url" }],
    replied: 312,
    failed: 30,
  },
  {
    id: "b3",
    name: "Promo Ramadhan Glow Set",
    channel: "whatsapp",
    audience: "All Contacts · 84,221",
    reach: 84221,
    delivered: 0,
    read: 0,
    clicks: 0,
    sentAt: "20 Nov 2026 · 08:00",
    status: "Scheduled",
    channelId: "wa-main",
    listIds: ["ls-community", "ls-launch"],
    totalAudience: 84221,
    sendMode: "schedule",
    scheduleDate: "2026-11-20",
    scheduleTime: "08:00",
    createdAtDate: "2026-06-24",
    createdBy: "Putri Anggraini",
    createdAt: "2 days ago",
    contentMode: "manual",
    body: "Hi {{name}}, Promo Ramadhan Glow Set mulai Jumat jam 8 pagi. Akses awal untuk Beauty Club.",
    footer: "Balas STOP untuk berhenti.",
    buttons: [{ label: "Preview drop", kind: "url" }],
    replied: 0,
    failed: 0,
  },
  {
    id: "b-sched-blocked",
    name: "Mid-Year Clearance Reminder",
    channel: "whatsapp",
    audience: "Reseller · 1,820",
    reach: 0,
    delivered: 0,
    read: 0,
    clicks: 0,
    sentAt: "12 Sep 2026 · 10:00",
    status: "Scheduled",
    channelId: "wa-bdg",
    listIds: ["ls-launch"],
    totalAudience: 1820,
    sendMode: "schedule",
    scheduleDate: "2026-09-12",
    scheduleTime: "10:00",
    // Switched off before the send and never switched back on in time.
    activation: "inactive",
    createdAtDate: "2026-09-01",
    createdBy: "Bagus Pratama",
    createdAt: "01 Sep 2026 · 14:20",
    contentMode: "template",
    templateId: "tp3",
    body: "Hi {{name}}, stok clearance pertengahan tahun tinggal sedikit. Hubungi kami untuk daftar harga reseller.",
    footer: "Aroma Abadi",
    replied: 0,
    failed: 0,
  },
  {
    id: "b4",
    name: "Corporate Hampers Lebaran",
    channel: "whatsapp",
    audience: "Corporate · 612",
    reach: 612,
    delivered: 610,
    read: 588,
    clicks: 244,
    sentAt: "3 days ago",
    sentAtDate: "2026-07-22",
    status: "Sent",
    channelId: "wa-jkt",
    listIds: ["ls-vip"],
    totalAudience: 612,
    sendMode: "now",
    createdAtDate: "2026-07-22",
    createdBy: "Siti Rahmawati",
    createdAt: "3 days ago",
    contentMode: "template",
    templateId: "tp2",
    body: "Hi {{name}}, katalog hampers Lebaran corporate kamu sudah siap. Harga bulk terlampir.",
    buttons: [{ label: "Download katalog", kind: "url" }],
    replied: 48,
    failed: 2,
  },
  {
    id: "b5",
    name: "Beauty Club Tier Refresh",
    channel: "whatsapp",
    audience: "Active Buyers · 22,114",
    reach: 22114,
    delivered: 0,
    read: 0,
    clicks: 0,
    sentAt: "Not sent",
    status: "Draft",
    channelId: "wa-main",
    listIds: ["ls-community"],
    totalAudience: 22114,
    sendMode: "now",
    createdAtDate: "2026-07-30",
    createdBy: "Indah Permata",
    createdAt: "30 minutes ago",
    contentMode: "template",
    templateId: "tp6",
    body: "Selamat {{name}}! Kamu naik ke tier Beauty Club berikutnya. Berikut benefit baru untukmu.",
    buttons: [{ label: "Lihat benefit", kind: "url" }],
    replied: 0,
    failed: 0,
  },
];

/** Two years of sends behind the authored handful above.
 *
 * The five broadcasts written out by hand carry the detail the Broadcast
 * module is built to show — recurring runs, per-recipient promo codes, a
 * partial send. They all went out in one fortnight of July 2026, which was
 * the whole of this workspace's history until the Overview learned to look
 * further back. These fill in the rest: an ordinary weekly campaign cadence
 * from January 2023 to today, against an audience that grows as the contact
 * base does, so the Overview's broadcast tiles have something to report in
 * every window the date filter offers. */
function broadcastHistory(): Broadcast[] {
  const MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  // Written out rather than localised: toLocaleString resolves against the
  // host locale, which is not the same on the server as in the browser.
  const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  const CAMPAIGNS: { name: string; list: string; label: string; body: string }[] = [
    {
      name: "Restock Alert: Sisley Real Flawless",
      list: "ls-vip",
      label: "VIP",
      body: "Hi {{name}}, Real Flawless Foundation sudah restock. Stok terbatas ya!",
    },
    {
      name: "Promo Akhir Bulan: Semua Brand",
      list: "ls-launch",
      label: "All Customers",
      body: "Hi {{name}}, promo akhir bulan sudah dibuka. Cek koleksi favoritmu sebelum kehabisan.",
    },
    {
      name: "Beauty Club: Tips Shade Matching",
      list: "ls-vip",
      label: "Beauty Club",
      body: "Hi {{name}}, bingung pilih shade? Balas chat ini, ARMA bantu carikan yang paling cocok.",
    },
    {
      name: "Laura Mercier: Translucent Powder Bundle",
      list: "ls-launch",
      label: "All Customers",
      body: "Hi {{name}}, bundle Translucent Powder + Setting Spray hemat Rp120.000 minggu ini.",
    },
    {
      name: "Rimmel: Setting Spray Ultra-Blur",
      list: "ls-surabaya",
      label: "Surabaya",
      body: "Hi {{name}}, Setting Spray Ultra-Blur sudah tersedia lagi. Pengiriman Surabaya 1 hari.",
    },
    {
      name: "BareMinerals: Blush Color Infusion",
      list: "ls-launch",
      label: "All Customers",
      body: "Hi {{name}}, Blush Color Infusion ada 6 shade baru. Mau lihat swatch-nya?",
    },
    {
      name: "Dolce & Gabbana: Caviar Lipstick",
      list: "ls-vip",
      label: "VIP",
      body: "Hi {{name}}, Caviar Hydra-Crème Lipstick edisi terbaru sudah bisa dipesan.",
    },
    {
      name: "Reminder Keranjang: Belum Checkout",
      list: "ls-launch",
      label: "Pending Checkout",
      body: "Hi {{name}}, pesananmu masih tersimpan. Mau ARMA bantu selesaikan sekarang?",
    },
  ];
  const SENDERS = ["Putri Anggraini", "Noor Hassan", "Aria Kapoor"];

  const out: Broadcast[] = [];
  const first = Date.UTC(2023, 0, 8);
  const last = todayWIBUtc();
  const span = Math.max(1, last - first);
  const rand = rng(77_2025);
  let n = 0;

  for (let t = first; t <= last; t += (5 + Math.floor(rand() * 5)) * 86_400_000) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    // July 2026 belongs to the authored sends.
    if (iso >= "2026-07-18" && iso <= "2026-07-30") continue;

    const progress = (t - first) / span;
    const campaign = CAMPAIGNS[n % CAMPAIGNS.length];
    const reach = Math.round((1400 + 2200 * progress) * (0.85 + rand() * 0.3));
    const delivered = Math.round(reach * (0.975 + rand() * 0.02));
    const read = Math.round(delivered * (0.78 + rand() * 0.15));
    const clicks = Math.round(read * (0.2 + rand() * 0.22));
    const replied = Math.round(read * (0.03 + rand() * 0.05));
    const sentAt = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${String(8 + Math.floor(rand() * 4)).padStart(2, "0")}:00`;

    out.push({
      id: `b-h${String(n + 1).padStart(3, "0")}`,
      name: `${campaign.name} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
      channel: "whatsapp",
      audience: `${campaign.label} · ${thousands(reach)}`,
      reach,
      delivered,
      read,
      clicks,
      sentAt,
      sentAtDate: iso,
      status: "Sent",
      channelId: "wa-main",
      listIds: [campaign.list],
      totalAudience: reach,
      sendMode: "now",
      createdAtDate: iso,
      createdBy: SENDERS[n % SENDERS.length],
      createdAt: sentAt,
      contentMode: "manual",
      body: campaign.body,
      footer: "Balas STOP untuk berhenti.",
      replied,
      failed: reach - delivered,
    });
    n += 1;
  }
  return out.reverse();
}

/** Newest first — the order the Broadcast list and the Overview both read in.
 *  A scheduled send has no sentAtDate and sorts by the date it will go out. */
export const broadcasts: Broadcast[] = [...authoredBroadcasts, ...broadcastHistory()].sort((a, b) =>
  (b.sentAtDate ?? b.scheduleDate ?? b.createdAtDate ?? "").localeCompare(
    a.sentAtDate ?? a.scheduleDate ?? a.createdAtDate ?? "",
  ),
);

export const recentActivity = [
  {
    id: "a0",
    icon: "alert",
    text: 'Event "Aroma Abadi Beauty Class" successfully scheduled, 87 contacts registered',
    time: "Just now",
  },
  {
    id: "a1",
    icon: "send",
    text: 'Broadcast "Velvet Rouge: VIP Early Access" sent to 12,380 contacts',
    time: "2m ago",
  },
  {
    id: "a2",
    icon: "user",
    text: "Siti Rahmawati tagged as VIP by Putri Anggraini",
    time: "14m ago",
  },
  {
    id: "a3",
    icon: "msg",
    text: 'Template "Beauty Club Upgrade" submitted for review',
    time: "32m ago",
  },
  {
    id: "a4",
    icon: "alert",
    text: "WhatsApp channel quality rating increased to High",
    time: "1h ago",
  },
  { id: "a5", icon: "user", text: "47 new contacts imported from POS sync", time: "2h ago" },
];

export type ConnectedChannel = {
  id: string;
  channel: Channel;
  name: string;
  handle: string;
  status: "connected" | "disconnected";
};

export const connectedChannels: ConnectedChannel[] = [
  {
    id: "wa-main",
    channel: "whatsapp",
    name: "Arma by Aroma Abadi",
    handle: "+62 811 9001 2233",
    status: "connected",
  },
];
