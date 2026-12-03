import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  timestamp,
  boolean,
  check,
  index,
  uniqueIndex,
  jsonb,
  date,
  customType,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  role: text("role").notNull().default("user"),
  sessionVersion: integer("session_version").notNull().default(0),
  loginAlertsEnabled: boolean("login_alerts_enabled").notNull().default(true),
  requireWithdrawalConfirmation: boolean("require_withdrawal_confirmation").notNull().default(false),
  // Trusted "shipper" accounts book carrier labels without the shared booking password; PayPack pays
  // the carrier and later invoices the account for those labels (see shipments.billing_status).
  canBookShipments: boolean("can_book_shipments").notNull().default(false),
  // Shipper terms: bookings stop once unpaid labels would exceed the credit limit (null = no limit),
  // and every label is billed at carrier cost plus this markup.
  shippingCreditLimit: numeric("shipping_credit_limit", { precision: 10, scale: 2 }),
  shippingMarkupPct: numeric("shipping_markup_pct", { precision: 5, scale: 2 }).notNull().default("0"),
  // Up to five sender addresses the user keeps for new shipments; the one marked default pre-fills the wizard.
  senderAddressBook: jsonb("sender_address_book").$type<SavedSenderColumn[]>().notNull().default(sql`'[]'::jsonb`),
  // Admin sanctions: "restricted" can sign in but can't move money or open deals; "suspended" can't sign in.
  status: text("status").notNull().default("active"),
  statusReason: text("status_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("users_role_check", sql`${table.role} in ('user', 'admin')`),
  check("users_status_check", sql`${table.status} in ('active', 'restricted', 'suspended')`),
])

/** Audit trail of admin actions on user accounts (role changes and sanctions). */
export const userModerationEvents = pgTable("user_moderation_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  adminUserId: uuid("admin_user_id").references(() => users.id),
  action: text("action").notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check(
    "user_moderation_action_check",
    sql`${table.action} in ('restrict', 'suspend', 'reinstate', 'make_admin', 'remove_admin', 'enable_shipping', 'disable_shipping')`,
  ),
  index("user_moderation_events_user_idx").on(table.userId, table.createdAt.desc()),
])

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const deals = pgTable("deals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
  imagesJson: text("images_json").notNull().default(""),
  price: numeric("price", { precision: 12, scale: 2 }).notNull(),
  shippingPrice: numeric("shipping_price", { precision: 12, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("EUR"),
  status: text("status").notNull(),
  role: text("role").notNull(),
  counterparty: text("counterparty").notNull().default(""),
  counterpartyAvatar: text("counterparty_avatar"),
  sourceUrl: text("source_url"),
  sourcePlatform: text("source_platform"),
  paymentMethod: text("payment_method"),
  paymentCryptoCoin: text("payment_crypto_coin"),
  carrier: text("carrier"),
  trackingNumber: text("tracking_number"),
  boxLengthCm: numeric("box_length_cm", { precision: 8, scale: 2 }),
  boxWidthCm: numeric("box_width_cm", { precision: 8, scale: 2 }),
  boxHeightCm: numeric("box_height_cm", { precision: 8, scale: 2 }),
  // False for services and in-person handovers: no address, no carrier, the seller marks it handed over.
  requiresShipping: boolean("requires_shipping").notNull().default(true),
  // Where the seller sends the item — filled in by the buyer when paying into escrow.
  deliveryName: text("delivery_name"),
  deliveryPhone: text("delivery_phone"),
  deliveryStreet: text("delivery_street"),
  deliveryCity: text("delivery_city"),
  deliveryPostcode: text("delivery_postcode"),
  deliveryCountry: text("delivery_country"),
  deliveryNote: text("delivery_note"),
  // Lifecycle milestones, so both sides see when each step happened.
  paidAt: timestamp("paid_at", { withTimezone: true }),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check(
    "deals_status_check",
    sql`${table.status} in ('pending', 'escrow', 'shipped', 'completed', 'disputed', 'cancelled')`,
  ),
  check("deals_role_check", sql`${table.role} in ('buyer', 'seller')`),
  index("deals_created_at_idx").on(table.createdAt.desc()),
  index("deals_user_id_idx").on(table.userId),
])

/** Everything that happened on a deal, in order — drives the timeline both sides see. */
export const dealEvents = pgTable("deal_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  type: text("type").notNull(),
  message: text("message").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("deal_events_deal_id_idx").on(table.dealId, table.createdAt),
])

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea"
  },
})

/** Documents either side attaches to a deal (a contract, an invoice…). PDFs only, kept small. */
export const dealAttachments = pgTable("deal_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  uploadedByUserId: uuid("uploaded_by_user_id").notNull().references(() => users.id),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull().default("application/pdf"),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("deal_attachments_deal_id_idx").on(table.dealId, table.createdAt),
])

export const walletTransactions = pgTable("wallet_transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  status: text("status").notNull().default("completed"),
  relatedDealId: uuid("related_deal_id").references(() => deals.id),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("wallet_tx_type_check", sql`${table.type} in ('topup', 'withdrawal', 'payout', 'escrow_hold', 'refund')`),
  check(
    "wallet_tx_status_check",
    sql`${table.status} in ('pending', 'processing', 'completed', 'failed')`,
  ),
  index("wallet_tx_user_id_idx").on(table.userId),
  index("wallet_tx_created_at_idx").on(table.createdAt.desc()),
])

export const dealParticipants = pgTable("deal_participants", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id),
  role: text("role").notNull(),
  invitedEmail: text("invited_email"),
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("deal_participants_role_check", sql`${table.role} in ('buyer', 'seller')`),
  uniqueIndex("deal_participants_deal_user_idx")
    .on(table.dealId, table.userId)
    .where(sql`${table.userId} is not null`),
  uniqueIndex("deal_participants_deal_email_idx")
    .on(table.dealId, table.invitedEmail)
    .where(sql`${table.invitedEmail} is not null`),
  uniqueIndex("deal_participants_deal_role_joined_idx")
    .on(table.dealId, table.role)
    .where(sql`${table.userId} is not null`),
  index("deal_participants_user_id_idx").on(table.userId),
])

export const chatThreads = pgTable("chat_threads", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull().unique().references(() => deals.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const chatMessages = pgTable("chat_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  threadId: uuid("thread_id").notNull().references(() => chatThreads.id, { onDelete: "cascade" }),
  senderUserId: uuid("sender_user_id").notNull().references(() => users.id),
  content: text("content").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("chat_messages_thread_created_idx").on(table.threadId, table.createdAt),
])

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  relatedHref: text("related_href"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("notifications_type_check", sql`${table.type} in ('deal', 'shipment', 'security', 'wallet', 'chat')`),
  index("notifications_user_created_idx").on(table.userId, table.createdAt.desc()),
])

export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  openedByUserId: uuid("opened_by_user_id").notNull().references(() => users.id),
  status: text("status").notNull().default("open"),
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (table) => [
  check("disputes_status_check", sql`${table.status} in ('open', 'needs-info', 'resolved')`),
  index("disputes_deal_id_idx").on(table.dealId),
  index("disputes_created_at_idx").on(table.createdAt.desc()),
])

export const disputeEvents = pgTable("dispute_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  disputeId: uuid("dispute_id").notNull().references(() => disputes.id, { onDelete: "cascade" }),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("dispute_events_dispute_id_idx").on(table.disputeId, table.createdAt),
])

export const ratings = pgTable("ratings", {
  id: uuid("id").primaryKey().defaultRandom(),
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  raterUserId: uuid("rater_user_id").notNull().references(() => users.id),
  ratedUserId: uuid("rated_user_id").notNull().references(() => users.id),
  score: integer("score").notNull(),
  comment: text("comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("ratings_score_check", sql`${table.score} >= 1 and ${table.score} <= 5`),
  uniqueIndex("ratings_deal_rater_idx").on(table.dealId, table.raterUserId),
  index("ratings_rated_user_id_idx").on(table.ratedUserId),
])

export const kycVerifications = pgTable("kyc_verifications", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
  status: text("status").notNull().default("unverified"),
  riskLevel: text("risk_level").notNull().default("low"),
  reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("kyc_status_check", sql`${table.status} in ('unverified', 'pending', 'approved', 'rejected')`),
  check("kyc_risk_check", sql`${table.riskLevel} in ('low', 'medium', 'high')`),
])

export const riskFlags = pgTable("risk_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  label: text("label").notNull(),
  source: text("source").notNull().default("system"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("risk_flags_user_id_idx").on(table.userId),
])

export const paymentMethods = pgTable("payment_methods", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  kind: text("kind").notNull(),
  brand: text("brand"),
  last4: text("last4"),
  holderName: text("holder_name"),
  expiry: text("expiry"),
  bankName: text("bank_name"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("payment_methods_kind_check", sql`${table.kind} in ('card', 'bank')`),
  index("payment_methods_user_id_idx").on(table.userId),
])

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  label: text("label").notNull(),
  keyHash: text("key_hash").notNull(),
  keyPreview: text("key_preview").notNull(),
  environment: text("environment").notNull(),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [
  check("api_keys_environment_check", sql`${table.environment} in ('live', 'test')`),
  check("api_keys_status_check", sql`${table.status} in ('active', 'revoked')`),
  index("api_keys_user_id_idx").on(table.userId),
])

export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id),
  emailDealUpdates: boolean("email_deal_updates").notNull().default(true),
  emailPaymentReceived: boolean("email_payment_received").notNull().default(true),
  emailMarketing: boolean("email_marketing").notNull().default(false),
  pushNewMessages: boolean("push_new_messages").notNull().default(true),
  pushShippingUpdates: boolean("push_shipping_updates").notNull().default(true),
  pushSecurityAlerts: boolean("push_security_alerts").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
})

/** One entry of users.sender_address_book (see SavedSender in lib/shipments). */
export interface SavedSenderColumn {
  id: string
  label: string
  name: string
  country: string
  zip: string
  city: string
  street: string
  phone: string
  email: string
  state?: string | null
  isDefault: boolean
}

/** Structured postal address + contact, needed to book a real carrier shipment. */
export interface ShipmentAddressColumn {
  country: string
  zip: string
  city: string
  street: string
  phone: string
  email: string
  state?: string | null
  servicePoint?: {
    id: string
    name: string
    carrierCode: string
    carrierName: string
    shopType: string | null
    street: string
    zip: string
    city: string
    country: string
    distanceM: number | null
  } | null
}

export const shipments = pgTable("shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  dealId: uuid("deal_id").references(() => deals.id, { onDelete: "set null" }),
  senderName: text("sender_name").notNull(),
  senderLocation: text("sender_location").notNull(),
  receiverName: text("receiver_name").notNull(),
  receiverLocation: text("receiver_location").notNull(),
  serviceTier: text("service_tier").notNull(),
  weightKg: numeric("weight_kg", { precision: 6, scale: 2 }).notNull(),
  lengthCm: numeric("length_cm", { precision: 6, scale: 1 }).notNull(),
  widthCm: numeric("width_cm", { precision: 6, scale: 1 }).notNull(),
  heightCm: numeric("height_cm", { precision: 6, scale: 1 }).notNull(),
  estimatedCost: numeric("estimated_cost", { precision: 10, scale: 2 }).notNull(),
  estimatedCurrency: text("estimated_currency").notNull().default("EUR"),
  trackingNumber: text("tracking_number").notNull(),
  status: text("status").notNull(),
  // "internal" = our own estimate/tracking only; "eurosender" / "sendcloud" = a real booked order with that broker.
  provider: text("provider").notNull().default("internal"),
  providerOrderCode: text("provider_order_code"),
  carrierName: text("carrier_name"),
  trackingUrl: text("tracking_url"),
  labelUrl: text("label_url"),
  pickupDate: date("pickup_date", { mode: "string" }),
  senderAddress: jsonb("sender_address").$type<ShipmentAddressColumn>(),
  receiverAddress: jsonb("receiver_address").$type<ShipmentAddressColumn>(),
  // Invoicing of labels PayPack paid for on behalf of a shipper account: "none" = not billable
  // (internal estimate, or booked with the shared password), then unbilled → invoiced → paid.
  billingStatus: text("billing_status").notNull().default("none"),
  // What the shipper is invoiced for this label: carrier cost plus their markup at booking time.
  billedAmount: numeric("billed_amount", { precision: 10, scale: 2 }),
  invoiceRef: text("invoice_ref"),
  invoicedAt: timestamp("invoiced_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("shipments_billing_status_check", sql`${table.billingStatus} in ('none', 'unbilled', 'invoiced', 'paid')`),
  index("shipments_billing_idx").on(table.userId, table.billingStatus),
  check("shipments_provider_check", sql`${table.provider} in ('internal', 'eurosender', 'sendcloud')`),
  uniqueIndex("shipments_provider_order_code_idx").on(table.providerOrderCode),
  check("shipments_status_check", sql`${table.status} in ('arrived', 'ready-for-pickup', 'in-transit', 'pending')`),
  check("shipments_tier_check", sql`${table.serviceTier} in ('economy', 'standard', 'express')`),
  index("shipments_user_id_idx").on(table.userId),
])
