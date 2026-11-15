/**
 * @typedef {{ type: string, value: string }} DwrParam
 * @typedef {{ scriptName: string, methodName: string, callId: string, params: DwrParam[] }} DwrCall
 * @typedef {{ callCount: number, calls: DwrCall[] }} ParsedRequest
 * @typedef {{ callId: string, value: string|null, error: string|null }} DwrResult
 * @typedef {{ results: DwrResult[] }} ParsedResponse
 * @typedef {{ type: 'dwr-call', url: string, requestBody: string, body: string }} RawMessage
 * @typedef {{ id: number, raw: RawMessage, req: ParsedRequest, res: ParsedResponse }} CallEntry
 */
export {};
