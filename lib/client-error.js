"use strict";

/**
 * @param {string} code
 * @param {string} message
 */
const createClientError = (code, message) => ({
	ok: false,
	clientError: true,
	error: {
		code,
		message,
	},
});

/**
 * @param {string} message
 */
const createInvalidParameterError = (message) => createClientError("InvalidParameter", message);

/**
 * @param {{ clientError?: boolean, error?: { code?: string, message?: string } }} result
 */
const isClientErrorResult = (result) => Boolean(result?.clientError && result?.error);

module.exports = {
	createClientError,
	createInvalidParameterError,
	isClientErrorResult,
};
