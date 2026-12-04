/** fetch hacia servicios externos (PSN, YouTube, PriceCharting); en los tests, uno falso. */
export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export const FETCH = Symbol('FETCH');
