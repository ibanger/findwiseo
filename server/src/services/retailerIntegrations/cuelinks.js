import { env } from '../../config/env.js';
import { registerAdapter } from './index.js';

// Placeholder for the future Cuelinks phase. Credentials stay server-side in env and are never sent to the client.
// buildAffiliateUrl will be implemented once the Cuelinks API details are confirmed against its documentation.
const cuelinksAdapter = {
  name: 'cuelinks',
  isConfigured() {
    return Boolean(env.cuelinks.apiKey && env.cuelinks.channelId);
  },
  async buildAffiliateUrl() {
    throw new Error('Cuelinks integration is not implemented yet');
  },
};

registerAdapter('cuelinks', cuelinksAdapter);
export default cuelinksAdapter;
