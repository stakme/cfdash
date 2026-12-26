import { DurableObject } from "cloudflare:workers";
import { createCfdashWorker } from "./router.js";
import { createCfdashStoreClass } from "./store/cfdash-store.js";

export const CfdashStore = createCfdashStoreClass(DurableObject);
export { createCfdashWorker };

export default createCfdashWorker();
