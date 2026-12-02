import { register } from "node:module";

// The app's TypeScript sources use .js in type-only imports to match emitted
// build output. Native Node tests execute the source directly, so resolve a
// missing relative .js source import to its .ts counterpart.
register("./resolve-loader.mjs", import.meta.url);
