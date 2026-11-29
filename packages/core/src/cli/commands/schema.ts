/**
 * emdash schema
 *
 * Manage collections and fields via the remote API
 */

import { readFile } from "node:fs/promises";

import { defineCommand } from "citty";
import { consola } from "consola";

import { EmDashApiError } from "../../client/index.js";
import { FIELD_TYPES } from "../../schema/types.js";
import { connectionArgs as commonArgs, createClientFromArgs } from "../client-factory.js";
import { configureOutputMode, output } from "../output.js";

/** Parse field validation JSON from `--validation` or `--validation-file`. */
export async function readValidationInput(args: {
	validation?: string;
	"validation-file"?: string;
}): Promise<Record<string, unknown> | undefined> {
	const hasInline = args.validation !== undefined;
	const hasFile = args["validation-file"] !== undefined;

	if (hasInline && hasFile) {
		throw new Error("Provide either --validation or --validation-file, not both");
	}
	if (!hasInline && !hasFile) {
		return undefined;
	}

	let parsed: unknown;
	if (hasInline) {
		try {
			parsed = JSON.parse(args.validation!);
		} catch {
			throw new Error("Invalid JSON in --validation argument");
		}
	} else {
		const filePath = args["validation-file"]!;
		try {
			const content = await readFile(filePath, "utf-8");
			parsed = JSON.parse(content);
		} catch (error) {
			if (error instanceof SyntaxError) {
				throw new Error(`Invalid JSON in file: ${filePath}`, { cause: error });
			}
			throw error;
		}
	}

	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new Error("Validation rules must be a JSON object");
	}

	return parsed as Record<string, unknown>;
}

/** Format API validation issues alongside the error message for CLI output. */
export function formatSchemaCliError(error: unknown): string {
	if (error instanceof EmDashApiError) {
		const rawIssues = error.details?.issues;
		if (Array.isArray(rawIssues) && rawIssues.length > 0) {
			const formatted = rawIssues.flatMap((issue) => {
				if (!issue || typeof issue !== "object") return [];
				const path = "path" in issue && typeof issue.path === "string" ? issue.path : "";
				const message =
					"message" in issue && typeof issue.message === "string" ? issue.message : "";
				if (!message) return [];
				return [path ? `${path}: ${message}` : message];
			});
			if (formatted.length > 0) {
				return `${error.message}: ${formatted.join("; ")}`;
			}
		}
		return error.message;
	}
	return error instanceof Error ? error.message : "Unknown error";
}

const listCommand = defineCommand({
	meta: {
		name: "list",
		description: "List all collections",
	},
	args: {
		...commonArgs,
	},
	async run({ args }) {
		configureOutputMode(args);
		try {
			const client = createClientFromArgs(args);
			const collections = await client.collections();
			output(collections, args);
		} catch (error) {
			consola.error(error instanceof Error ? error.message : "Unknown error");
			process.exit(1);
		}
	},
});

const getCommand = defineCommand({
	meta: {
		name: "get",
		description: "Get collection with fields",
	},
	args: {
		collection: {
			type: "positional",
			description: "Collection slug",
			required: true,
		},
		...commonArgs,
	},
	async run({ args }) {
		configureOutputMode(args);
		try {
			const client = createClientFromArgs(args);
			const collection = await client.collection(args.collection);
			output(collection, args);
		} catch (error) {
			consola.error(error instanceof Error ? error.message : "Unknown error");
			process.exit(1);
		}
	},
});

const createCommand = defineCommand({
	meta: {
		name: "create",
		description: "Create a collection",
	},
	args: {
		collection: {
			type: "positional",
			description: "Collection slug",
			required: true,
		},
		label: {
			type: "string",
			description: "Collection label",
			required: true,
		},
		"label-singular": {
			type: "string",
			description: "Singular label (defaults to label)",
		},
		description: {
			type: "string",
			description: "Collection description",
		},
		...commonArgs,
	},
	async run({ args }) {
		configureOutputMode(args);
		try {
			const client = createClientFromArgs(args);
			const data = await client.createCollection({
				slug: args.collection,
				label: args.label,
				labelSingular: args["label-singular"] || args.label,
				description: args.description,
			});
			consola.success(`Created collection "${args.collection}"`);
			output(data, args);
		} catch (error) {
			consola.error(error instanceof Error ? error.message : "Unknown error");
			process.exit(1);
		}
	},
});

const deleteCommand = defineCommand({
	meta: {
		name: "delete",
		description: "Delete a collection",
	},
	args: {
		collection: {
			type: "positional",
			description: "Collection slug",
			required: true,
		},
		force: {
			type: "boolean",
			description: "Skip confirmation and delete even if the collection has content",
		},
		...commonArgs,
	},
	async run({ args }) {
		configureOutputMode(args);
		try {
			if (!args.force) {
				const confirmed = await consola.prompt(`Delete collection "${args.collection}"?`, {
					type: "confirm",
				});
				if (!confirmed) {
					consola.info("Cancelled");
					return;
				}
			}
			const client = createClientFromArgs(args);
			await client.deleteCollection(args.collection, { force: args.force });
			consola.success(`Deleted collection "${args.collection}"`);
		} catch (error) {
			consola.error(error instanceof Error ? error.message : "Unknown error");
			process.exit(1);
		}
	},
});

const addFieldCommand = defineCommand({
	meta: {
		name: "add-field",
		description: "Add a field to a collection",
	},
	args: {
		collection: {
			type: "positional",
			description: "Collection slug",
			required: true,
		},
		field: {
			type: "positional",
			description: "Field slug",
			required: true,
		},
		type: {
			type: "string",
			description: `Field type (${FIELD_TYPES.join(", ")})`,
			required: true,
		},
		label: {
			type: "string",
			description: "Field label",
		},
		required: {
			type: "boolean",
			description: "Whether the field is required",
		},
		validation: {
			type: "string",
			description: "Field validation rules as JSON string",
		},
		"validation-file": {
			type: "string",
			description: "Read field validation rules from a JSON file",
		},
		...commonArgs,
	},
	async run({ args }) {
		configureOutputMode(args);
		try {
			const validation = await readValidationInput(args);
			const client = createClientFromArgs(args);
			const data = await client.createField(args.collection, {
				slug: args.field,
				type: args.type,
				label: args.label || args.field,
				required: args.required,
				...(validation !== undefined ? { validation } : {}),
			});
			consola.success(`Added field "${args.field}" to "${args.collection}"`);
			output(data, args);
		} catch (error) {
			consola.error(formatSchemaCliError(error));
			process.exit(1);
		}
	},
});

const removeFieldCommand = defineCommand({
	meta: {
		name: "remove-field",
		description: "Remove a field from a collection",
	},
	args: {
		collection: {
			type: "positional",
			description: "Collection slug",
			required: true,
		},
		field: {
			type: "positional",
			description: "Field slug",
			required: true,
		},
		...commonArgs,
	},
	async run({ args }) {
		configureOutputMode(args);
		try {
			const client = createClientFromArgs(args);
			await client.deleteField(args.collection, args.field);
			consola.success(`Removed field "${args.field}" from "${args.collection}"`);
		} catch (error) {
			consola.error(error instanceof Error ? error.message : "Unknown error");
			process.exit(1);
		}
	},
});

export const schemaCommand = defineCommand({
	meta: {
		name: "schema",
		description: "Manage collections and fields",
	},
	subCommands: {
		list: listCommand,
		get: getCommand,
		create: createCommand,
		delete: deleteCommand,
		"add-field": addFieldCommand,
		"remove-field": removeFieldCommand,
	},
});
