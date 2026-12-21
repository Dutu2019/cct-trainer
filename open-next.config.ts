import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache: every page is static or client-side, so there is
// nothing to revalidate. See https://opennext.js.org/cloudflare/caching
export default defineCloudflareConfig({});
