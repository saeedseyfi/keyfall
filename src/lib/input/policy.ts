// Whether this page may use a device. A page embedded in another site's frame gets only
// the features that site allows it, and some browsers can report that before asking.

interface PolicyApi {
  allowsFeature(feature: string): boolean;
}

type Feature = 'microphone' | 'midi' | 'camera';

/** True when the page runs inside another page's frame. */
const embedded = typeof window !== 'undefined' && window.self !== window.top;

/** False when the page's permissions policy turns `feature` off; null when the browser can't say. */
export function policyAllows(feature: Feature): boolean | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & { permissionsPolicy?: PolicyApi; featurePolicy?: PolicyApi };
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  return policy ? policy.allowsFeature(feature) : null;
}

/** Whether a refused request for `feature` came from the page around this one, not the player. */
export function refusedByFrame(feature: Feature): boolean {
  // Unless the browser reports that the page around allows the feature, a refusal
  // inside a frame almost always comes from there.
  return embedded && policyAllows(feature) !== true;
}
