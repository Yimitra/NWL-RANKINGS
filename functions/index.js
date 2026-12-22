/* the home page with ?b= ?l= ?g= ?n= gets that page's link-preview tags (Pages version) */
import { sitePreview } from '../server/preview.js';
export const onRequestGet = sitePreview;
