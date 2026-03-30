import { pgTable, uuid, varchar, foreignKey, timestamp, text, integer, doublePrecision, boolean, numeric, unique, index, date, pgEnum } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const addressType = pgEnum("address_type", ['PHYSICAL', 'ALT', 'MAILING'])
export const contactType = pgEnum("contact_type", ['LANDOWNER', 'STAKEHOLDER', 'TENANT', 'CONTRACTOR', 'OTHER'])
export const phoneType = pgEnum("phone_type", ['MOBILE', 'HOME', 'WORK', 'SCHOOL'])


export const county = pgTable("county", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	countyName: varchar("county_name", { length: 255 }).notNull(),
});

export const consideration = pgTable("consideration", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	easementType: varchar("easement_type"),
	permits: varchar(),
	tws: varchar(),
	atws: varchar(),
	tar: varchar(),
	par: varchar(),
	roddage: varchar(),
	feet: varchar(),
	miles: varchar(),
	crossingFeet: varchar("crossing_feet"),
	crossingMiles: varchar("crossing_miles"),
	permitsCross: varchar("permits_cross"),
	laydownYards: varchar("laydown_yards"),
	iol: varchar(),
	fol: varchar(),
}, (table) => [
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "consideration_tract_number_id_tract_number_id_fk"
		}),
]);

export const contactReport = pgTable("contact_report", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "contact_report_tract_number_id_tract_number_id_fk"
		}),
]);

export const featureLayer = pgTable("feature_layer", {
	projectId: uuid("project_id"),
	objectid: text(),
	trlName: text("trl_name"),
	parkName: text("park_name"),
	trlId: integer("trl_id"),
	segId: text("seg_id"),
	featureCode: text("feature_code"),
	featCmnt: text("feat_cmnt"),
	elevFt: text("elev_ft"),
	cityJur: text("city_jur"),
	zipCode: text("zip_code"),
	supDist: text("sup_dist"),
	xStreet: text("x_street"),
	parking: text(),
	photo: text(),
	lat: doublePrecision(),
	lon: doublePrecision(),
	fid: text().primaryKey().notNull(),
	pointX: doublePrecision("point_x"),
	pointY: doublePrecision("point_y"),
	objectId2: integer("object_id_2"),
	globalId: text("global_id"),
	creationDate: timestamp("creation_date", { withTimezone: true, mode: 'string' }),
	creator: text(),
	editDate: timestamp("edit_date", { withTimezone: true, mode: 'string' }),
	editor: text(),
	status: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.projectId],
			foreignColumns: [project.id],
			name: "feature_layer_project_id_project_id_fk"
		}),
]);

export const insuranceRequirement = pgTable("insurance_requirement", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	statutoryCoverage: varchar("statutory_coverage"),
	employersLiability: varchar("employers_liability"),
	commercialGeneralLiability: varchar("commercial_general_liability"),
	automobileLiability: varchar("automobile_liability"),
	pollutionLiability: varchar("pollution_liability"),
	umbrellaExcessLiability: varchar("umbrella_excess_liability"),
	isActive: boolean("is_active").default(true),
	editTimestamp: timestamp("edit_timestamp", { withTimezone: true, mode: 'string' }).defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "insurance_requirement_tract_number_id_tract_number_id_fk"
		}),
]);

export const note = pgTable("note", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	date: timestamp({ withTimezone: true, mode: 'string' }).defaultNow(),
	comment: varchar(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "note_tract_number_id_tract_number_id_fk"
		}),
]);

export const plat = pgTable("plat", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	easementWidth: numeric("easement_width"),
	landAcreage: numeric("land_acreage"),
	sqFt: numeric("sq_ft"),
	totalLengthCl: numeric("total_length_cl"),
	tar: varchar(),
	par: varchar(),
	atws: varchar(),
	tws: varchar(),
	mlv: varchar(),
	county: varchar(),
	survey: varchar(),
	abstract: varchar(),
	legalDescription: text("legal_description"),
	pob: varchar(),
	pot: varchar(),
	xCoordinate: numeric("x_coordinate"),
	yCoordinate: numeric("y_coordinate"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "plat_tract_number_id_tract_number_id_fk"
		}),
]);

export const contact = pgTable("contact", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	firstName: varchar("first_name"),
	lastName: varchar("last_name"),
	company: varchar(),
	title: varchar(),
	phone: varchar(),
	email: varchar(),
	isPrimaryContact: boolean("is_primary_contact").default(false),
	isLandowner: boolean("is_landowner").default(false),
	phoneType: phoneType("phone_type"),
	contactType: contactType("contact_type"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "contact_tract_number_id_tract_number_id_fk"
		}),
	unique("contact_email_unique").on(table.email),
]);

export const easement = pgTable("easement", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tractNumberId: uuid("tract_number_id"),
	executionDate: date("execution_date"),
	effectiveDate: date("effective_date"),
	legalDescription: text("legal_description"),
	survey: varchar(),
	grantee: varchar(),
	grantor: varchar(),
	landownerAddress: text("landowner_address"),
	pipeProduct: varchar("pipe_product"),
	pipeSize: varchar("pipe_size"),
	pipeDepth: varchar("pipe_depth"),
	term: varchar(),
	termExtension: varchar("term_extension"),
	roddage: numeric(),
	mileage: numeric(),
	tws: varchar(),
	par: varchar(),
	aws: varchar(),
	tar: varchar(),
	mlv: varchar(),
	rights: text(),
	provisions: text(),
	notices: text(),
	insurance: text(),
	memo: text(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_easement_tract").using("btree", table.tractNumberId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.tractNumberId],
			foreignColumns: [tractNumber.id],
			name: "easement_tract_number_id_tract_number_id_fk"
		}),
]);

export const title = pgTable("title", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	ownershipPercentage: numeric("ownership_percentage").default('100'),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
});

export const address = pgTable("address", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	addressLine1: varchar("address_line1"),
	addressLine2: varchar("address_line2"),
	addressType: addressType("address_type"),
	city: varchar({ length: 255 }).notNull(),
	state: varchar({ length: 255 }).notNull(),
	zipCode: varchar("zip_code", { length: 255 }).notNull(),
	country: varchar({ length: 255 }).notNull(),
	contactId: uuid("contact_id").notNull(),
	countyId: uuid("county_id"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.contactId],
			foreignColumns: [contact.id],
			name: "address_contact_id_contact_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.countyId],
			foreignColumns: [county.id],
			name: "address_county_id_county_id_fk"
		}),
]);

export const tractNumber = pgTable("tract_number", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	fid: text(),
	trackNumber: varchar("track_number"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_tract_feature_layer_id").using("btree", table.fid.asc().nullsLast().op("text_ops")),
	index("idx_tract_feature_layer_id_track").using("btree", table.fid.asc().nullsLast().op("text_ops"), table.trackNumber.asc().nullsLast().op("text_ops")),
	index("idx_tract_number").using("btree", table.trackNumber.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.fid],
			foreignColumns: [featureLayer.fid],
			name: "tract_number_fid_feature_layer_fid_fk"
		}),
]);

export const project = pgTable("project", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	projectName: varchar("project_name", { length: 255 }).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
});
