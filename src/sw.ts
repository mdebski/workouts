// The service worker: keeps an offline copy of the app and serves it.
// An update downloads every file of the new version first, and checks each one. Only when
// all of them arrive whole does the new version install and take over; if any is missing,
// cut short or wrong, the update gives up and the version already on the device stays.

import { clientsClaim } from 'workbox-core';
import { addPlugins, cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { problemWith } from './lib/precheck.ts';

declare const self: { skipWaiting(): Promise<void>; __WB_MANIFEST: Array<string | { url: string; revision: string | null }> };

addPlugins([{
  // Runs on every download for the offline copy. Returning null refuses the file, which
  // makes Workbox fail the install, so nothing of the new version is used.
  async cacheWillUpdate({ request, response }) {
    // Read the whole file now, so a download that breaks off fails here.
    let body: ArrayBuffer;
    try { body = await response.clone().arrayBuffer(); } catch (e) {
      console.warn(`Update given up: ${request.url} didn't download`, e);
      return null;
    }
    const problem = problemWith(request.url, response, body);
    if (problem) {
      console.warn(`Update given up: ${request.url}: ${problem}`);
      return null;
    }
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  },
}]);

void self.skipWaiting();
clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
