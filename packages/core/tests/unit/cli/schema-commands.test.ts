import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { formatSchemaCliError, readValidationInput } from "../../../src/cli/commands/schema.js";
import { EmDashApiError } from "../../../src/client/index.js";

describe("schema CLI: readValidationInput", () => {
	let dir: string;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "emdash-schema-cli-"));
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it("returns undefined when neither flag is provided", async () => {
		await expect(readValidationInput({})).resolves.toBeUndefined();
	});

	it("parses an inline --validation JSON object", async () => {
		const input = {
			subFields: [{ slug: "text", label: "Bullet", type: "text", required: false }],
			minItems: 1,
			maxItems: 5,
		};

		await expect(readValidationInput({ validation: JSON.stringify(input) })).resolves.toEqual(
			input,
		);
	});

	it("reads a JSON object from --validation-file", async () => {
		const filePath = join(dir, "validation.json");
		const input = {
			subFields: [{ slug: "kind", label: "Kind", type: "select", options: ["note", "tip"] }],
		};
		await writeFile(filePath, JSON.stringify(input), "utf-8");

		await expect(readValidationInput({ "validation-file": filePath })).resolves.toEqual(input);
	});

	it("rejects passing both --validation and --validation-file", async () => {
		const filePath = join(dir, "validation.json");
		await writeFile(filePath, "{}", "utf-8");

		await expect(
			readValidationInput({ validation: "{}", "validation-file": filePath }),
		).rejects.toThrow("Provide either --validation or --validation-file, not both");
	});

	it.each(["", "{not-json"])("rejects malformed inline JSON %j", async (raw) => {
		await expect(readValidationInput({ validation: raw })).rejects.toThrow(
			"Invalid JSON in --validation argument",
		);
	});

	it("rejects malformed JSON in --validation-file", async () => {
		const filePath = join(dir, "bad.json");
		await writeFile(filePath, "{not-json", "utf-8");

		await expect(readValidationInput({ "validation-file": filePath })).rejects.toThrow(
			`Invalid JSON in file: ${filePath}`,
		);
	});

	it("rejects missing --validation-file", async () => {
		const filePath = join(dir, "missing.json");

		await expect(readValidationInput({ "validation-file": filePath })).rejects.toThrow();
	});

	it.each(["null", "[]", '"text"', "42", "true"])(
		"rejects non-object JSON value %s",
		async (raw) => {
			await expect(readValidationInput({ validation: raw })).rejects.toThrow(
				"Validation rules must be a JSON object",
			);
		},
	);
});

describe("schema CLI: formatSchemaCliError", () => {
	it("includes validation issue paths and messages from EmDashApiError", () => {
		const error = new EmDashApiError(400, "VALIDATION_ERROR", "Invalid request data", {
			issues: [
				{ path: "validation.subFields.0.type", message: "Invalid option" },
				{ path: "validation.maxItems", message: "maxItems must be >= minItems" },
			],
		});

		expect(formatSchemaCliError(error)).toBe(
			"Invalid request data: validation.subFields.0.type: Invalid option; validation.maxItems: maxItems must be >= minItems",
		);
	});

	it("falls back to error message when details have no issues", () => {
		const error = new EmDashApiError(404, "NOT_FOUND", "Collection not found");
		expect(formatSchemaCliError(error)).toBe("Collection not found");
	});
});
