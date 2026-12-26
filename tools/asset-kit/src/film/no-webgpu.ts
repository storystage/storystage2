/** The page that takes a film's pictures never uses WebGPU, so its engine stays out of the kit. */
export const WebGPUEngine = { IsSupportedAsync: Promise.resolve(false) };
