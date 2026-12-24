import { start } from './site/app';
import { raiseCurtain } from './site/curtain';

const uncovered = raiseCurtain();

// Room names are painted onto the model's floors, so wait for the typeface.
Promise.allSettled([document.fonts.load('800 40px Overpass'), document.fonts.load('700 16px Overpass')]).then(() => start(uncovered));
