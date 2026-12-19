import { buildHomeJsonLd as buildSharedHomeJsonLd } from '@mf/core/client/home-schema';
import { SITE } from '../config/site';

export function buildHomeJsonLd() {
  return buildSharedHomeJsonLd(SITE);
}
