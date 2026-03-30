import { relations } from "drizzle-orm/relations";
import { tractNumber, consideration, contactReport, project, featureLayer, insuranceRequirement, note, plat, contact, easement, address, county } from "./schema";

export const considerationRelations = relations(consideration, ({one}) => ({
	tractNumber: one(tractNumber, {
		fields: [consideration.tractNumberId],
		references: [tractNumber.id]
	}),
}));

export const tractNumberRelations = relations(tractNumber, ({one, many}) => ({
	considerations: many(consideration),
	contactReports: many(contactReport),
	insuranceRequirements: many(insuranceRequirement),
	notes: many(note),
	plats: many(plat),
	contacts: many(contact),
	easements: many(easement),
	featureLayer: one(featureLayer, {
		fields: [tractNumber.fid],
		references: [featureLayer.fid]
	}),
}));

export const contactReportRelations = relations(contactReport, ({one}) => ({
	tractNumber: one(tractNumber, {
		fields: [contactReport.tractNumberId],
		references: [tractNumber.id]
	}),
}));

export const featureLayerRelations = relations(featureLayer, ({one, many}) => ({
	project: one(project, {
		fields: [featureLayer.projectId],
		references: [project.id]
	}),
	tractNumbers: many(tractNumber),
}));

export const projectRelations = relations(project, ({many}) => ({
	featureLayers: many(featureLayer),
}));

export const insuranceRequirementRelations = relations(insuranceRequirement, ({one}) => ({
	tractNumber: one(tractNumber, {
		fields: [insuranceRequirement.tractNumberId],
		references: [tractNumber.id]
	}),
}));

export const noteRelations = relations(note, ({one}) => ({
	tractNumber: one(tractNumber, {
		fields: [note.tractNumberId],
		references: [tractNumber.id]
	}),
}));

export const platRelations = relations(plat, ({one}) => ({
	tractNumber: one(tractNumber, {
		fields: [plat.tractNumberId],
		references: [tractNumber.id]
	}),
}));

export const contactRelations = relations(contact, ({one, many}) => ({
	tractNumber: one(tractNumber, {
		fields: [contact.tractNumberId],
		references: [tractNumber.id]
	}),
	addresses: many(address),
}));

export const easementRelations = relations(easement, ({one}) => ({
	tractNumber: one(tractNumber, {
		fields: [easement.tractNumberId],
		references: [tractNumber.id]
	}),
}));

export const addressRelations = relations(address, ({one}) => ({
	contact: one(contact, {
		fields: [address.contactId],
		references: [contact.id]
	}),
	county: one(county, {
		fields: [address.countyId],
		references: [county.id]
	}),
}));

export const countyRelations = relations(county, ({many}) => ({
	addresses: many(address),
}));